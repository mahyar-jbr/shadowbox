// Run only against a fresh, disposable PostgreSQL 17 cluster. The Amplify
// roles are local fixtures. Every guest RPC call below runs as service_role.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { after, before, test } from "node:test";
import { pathToFileURL } from "node:url";
import { createGuest, ownsGuestCase, sampleExhibitFile } from "../guest.ts";
import seed from "../../sample/seed.json" with { type: "json" };

const socket = process.env.SB29_PG_SOCKET;
const driver = process.env.SB29_PG_DRIVER;
const schemaRef = process.env.SB29_SCHEMA_REF;
if (!socket || !isAbsolute(socket) || !/\/shadowbox-sb29\.[\w]+\/socket$/.test(socket) ||
  !driver || !isAbsolute(driver) || !schemaRef || !/^[a-f0-9]{40}$/.test(schemaRef)) {
  throw new Error("Set the disposable PostgreSQL socket, pg driver and SB-28 commit SHA. See db/README.md.");
}
const { default: { Pool } } = await import(pathToFileURL(driver));
const pool = new Pool({ host: socket, database: "postgres", user: "sb29_test_admin", port: 5432, max: 8 });
const roles = new Set(["anon", "authenticated", "service_role", "sb29_migration_owner"]);
const repo = new URL("../../", import.meta.url);
const git = (...args) => execFileSync("git", args, { cwd: repo, encoding: "utf8" });
const digest = (token) => createHash("sha256").update(token).digest();

async function as(role, sql, params) {
  assert(roles.has(role));
  const connection = await pool.connect();
  try {
    await connection.query(`set role ${role}`);
    return await connection.query(sql, params);
  } finally {
    try {
      await connection.query("reset role");
    } finally {
      connection.release();
    }
  }
}

async function rpc({ name, args }, role = "service_role") {
  const query = name === "create_sample_guest"
    ? ["select public.create_sample_guest($1, $2) as result", [args.token_digest, args.sample]]
    : ["select public.owns_sample_guest_case($1, $2) as result", [args.token_digest, args.case_id]];
  return (await as(role, ...query)).rows[0].result;
}

before(async () => {
  const { rows: [settings] } = await pool.query(`
    select current_setting('server_version_num') as version, current_setting('listen_addresses') as listen,
      current_setting('server_encoding') as encoding, to_regclass('public.cases') as existing_cases
  `);
  assert.equal(settings.version.slice(0, 2), "17");
  assert.equal(settings.listen, "");
  assert.equal(settings.encoding, "UTF8");
  assert.equal(settings.existing_cases, null);
  await pool.query(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create role sb29_migration_owner nologin;
    grant create on database postgres to sb29_migration_owner;
    grant create on schema public to sb29_migration_owner;
    create schema auth;
    create function auth.uid() returns text language sql stable set search_path = '' as $$
      select nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
    $$;
    grant usage on schema auth to anon, authenticated, service_role, sb29_migration_owner;
  `);

  const files = git("ls-tree", "-r", "--name-only", schemaRef, "migrations/")
    .split("\n").filter((path) => /^migrations\/\d{14}_\w+\.sql$/.test(path)).sort();
  assert.equal(files.length, 7);
  assert.match(files.at(-1), /_enforce_server_write_boundaries\.sql$/);
  for (const path of files) await as("sb29_migration_owner", git("show", `${schemaRef}:${path}`));
  const guestMigration = new URL("migrations/20261208203001_create_sample_guest_functions.sql", repo);
  await as("sb29_migration_owner", await readFile(guestMigration, "utf8"));
});

after(async () => pool.end());

test("creates the exact fictional case with a 24-hour lifetime and only a token digest", async () => {
  const guest = await createGuest(rpc);
  assert.deepEqual(Object.keys(guest).sort(), ["expiresAt", "guestToken", "sampleCaseId"]);
  const { rows: [sampleCase] } = await pool.query(`
    select *, hearing_date::text as date from public.cases where id = $1
  `, [guest.sampleCaseId]);
  assert.equal(sampleCase.user_id, null);
  assert.equal(sampleCase.consent_at, null);
  assert.equal(sampleCase.retention_extended, false);
  assert.ok(sampleCase.guest_token_hash.equals(digest(guest.guestToken)));
  assert.equal(sampleCase.delete_after - sampleCase.created_at, 24 * 60 * 60 * 1000);
  assert.equal(sampleCase.delete_after.toISOString(), guest.expiresAt);
  assert.deepEqual({
    type: sampleCase.type, title: sampleCase.title, hearingDate: sampleCase.date,
    details: sampleCase.details, notes: sampleCase.notes,
  }, seed.case);

  const { rows: exhibits } = await pool.query(`
    select number, title, doc_date::text as date, masked_text, status, s3_key
    from public.exhibits where case_id = $1 order by number
  `, [guest.sampleCaseId]);
  assert.deepEqual(exhibits.map(({ number, title, date, masked_text, status, s3_key }) => ({
    number, title, date, maskedText: masked_text, file: sampleExhibitFile(number), status, s3_key,
  })), seed.exhibits.map(({ summary, ...exhibit }) => ({ ...exhibit, status: "read", s3_key: null })));

  const { rows: events } = await pool.query(`
    select e.event_date::text as date, e.what, x.number, e.source, e.approved
    from public.events e left join public.exhibits x on (x.case_id, x.id) = (e.case_id, e.exhibit_id)
    where e.case_id = $1 order by e.event_date
  `, [guest.sampleCaseId]);
  assert.deepEqual(events, seed.events.map(({ date, what, exhibitNumber }) => ({
    date, what, number: exhibitNumber ?? null, source: "ai", approved: false,
  })));
});

test("authenticates the matching guest and denies mismatched, expired and signed-in cases", async () => {
  const first = await createGuest(rpc);
  const second = await createGuest(rpc);
  const { rows: [signedIn] } = await pool.query(`
    insert into public.cases (user_id, type, title, consent_at)
    values ('fictional-owner', 'LTB_T6', 'Fictional signed-in case', statement_timestamp()) returning id
  `);
  const { rows: [expired] } = await pool.query(`
    insert into public.cases (user_id, guest_token_hash, type, title, created_at)
    values (null, $1, 'LTB_T6', 'Expired sample', statement_timestamp() - interval '24 hours')
    returning id
  `, [digest("A".repeat(43))]);
  assert.equal(await ownsGuestCase(rpc, "A".repeat(43), expired.id), false);
  assert.equal(await ownsGuestCase(rpc, first.guestToken, first.sampleCaseId), true);
  assert.equal(await ownsGuestCase(rpc, second.guestToken, first.sampleCaseId), false);
  assert.equal(await ownsGuestCase(rpc, first.guestToken, signedIn.id), false);
  assert.equal(await ownsGuestCase(rpc, first.guestToken, randomUUID()), false);
  assert.equal(await ownsGuestCase(rpc, null, first.sampleCaseId), false);
});

test("concurrent guest requests have unique tokens and disjoint cases, exhibits and timelines", async () => {
  const guests = await Promise.all(Array.from({ length: 12 }, () => createGuest(rpc)));
  const ids = guests.map(({ sampleCaseId }) => sampleCaseId);
  assert.equal(new Set(ids).size, guests.length);
  assert.equal(new Set(guests.map(({ guestToken }) => guestToken)).size, guests.length);
  const result = await pool.query(`
    select c.id, array_agg(distinct x.id) as exhibits, count(distinct e.id)::integer as events
    from public.cases c
    join public.exhibits x on x.case_id = c.id join public.events e on e.case_id = c.id
    where c.id = any($1::uuid[]) group by c.id
  `, [ids]);
  assert.equal(result.rowCount, guests.length);
  assert.equal(new Set(result.rows.flatMap(({ exhibits }) => exhibits)).size, guests.length * 6);
  assert.ok(result.rows.every(({ exhibits, events }) => exhibits.length === 6 && events === 7));
  for (const guest of guests) assert.equal(await ownsGuestCase(rpc, guest.guestToken, guest.sampleCaseId), true);
});

test("a failure at the final event rolls back the new case and all copied records", async () => {
  const tally = async () => (await pool.query(`
    select (select count(*) from public.cases) as cases,
      (select count(*) from public.exhibits) as exhibits, (select count(*) from public.events) as events
  `)).rows[0];
  const counts = await tally();
  const brokenSeed = structuredClone(seed);
  brokenSeed.events.at(-1).exhibitNumber = 99;
  await assert.rejects(createGuest(async ({ name, args }) => {
    assert.equal(name, "create_sample_guest");
    const insert = rpc({ name, args: { ...args, sample: brokenSeed } });
    await assert.rejects(insert, { code: "23514", message: "A sample event refers to an unknown exhibit." });
    return insert;
  }), { message: "Could not start the sample case." });
  assert.deepEqual(await tally(), counts);
});

test("browser roles cannot call the guest RPCs or read guest rows", async () => {
  const token_digest = `\\x${digest("B".repeat(43)).toString("hex")}`;
  const guest = await createGuest(rpc);
  for (const role of ["anon", "authenticated"]) {
    await assert.rejects(rpc({ name: "create_sample_guest", args: { token_digest, sample: seed } }, role), { code: "42501" });
    await assert.rejects(rpc({ name: "owns_sample_guest_case", args: { token_digest, case_id: guest.sampleCaseId } }, role), { code: "42501" });
  }
  await assert.rejects(as("anon", "select id from public.cases"), { code: "42501" });
  const result = await as("authenticated", "select id from public.cases where id = $1", [guest.sampleCaseId]);
  assert.equal(result.rowCount, 0);
});
