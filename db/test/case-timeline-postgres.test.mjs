// Real PostgreSQL with fixture roles and JWT claims. Use a fresh local cluster.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { after, before, test } from "node:test";
import { pathToFileURL } from "node:url";
import { readCase, replaceTimeline } from "../case-timeline.ts";
import seed from "../../sample/seed.json" with { type: "json" };

const socket = process.env.SB30_PG_SOCKET;
const driver = process.env.SB30_PG_DRIVER;
const refs = [process.env.SB30_SB28_REF, process.env.SB30_SB29_REF];
if (!socket || !isAbsolute(socket) || !/\/shadowbox-sb30\.\w+\/socket$/.test(socket) ||
  !driver || !isAbsolute(driver) || !refs.every((ref) => ref && /^[a-f0-9]{40}$/.test(ref))) {
  throw new Error("Set the private PostgreSQL socket, pg driver and dependency commit SHAs. See db/case-timeline.md.");
}
const { default: { Pool } } = await import(pathToFileURL(driver));
const pool = new Pool({ host: socket, database: "postgres", user: "sb30_test_admin", port: 5432 });
const repo = new URL("../../", import.meta.url);
const git = (...args) => execFileSync("git", args, { cwd: repo, encoding: "utf8" });
const roles = new Set(["anon", "authenticated", "service_role", "sb30_migration_owner"]);

async function as(role, sql, args = [], subject) {
  assert(roles.has(role));
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(`set local role ${role}`);
    await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: subject })]);
    const result = await client.query(sql, args);
    await client.query("commit");
    return result.rows;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

const rpc = async (role, sql, args, subject) => (await as(role, sql, args, subject))[0].result;
const transport = {
  readAsUser: (jwt, { case_id }) => rpc("authenticated", "select public.read_case_snapshot($1) as result", [case_id], jwt),
  readAsGuest: ({ case_id, token_digest }) => rpc("service_role", "select public.read_case_snapshot($1, $2) as result", [case_id, token_digest]),
  replaceAsGuest: ({ case_id, token_digest, events }) => rpc("service_role",
    "select public.replace_guest_timeline($1, $2, $3) as result", [case_id, token_digest, JSON.stringify(events)]),
  sampleExhibitFile: (number) => seed.exhibits.find((exhibit) => exhibit.number === number)?.file,
};

const guestAccess = () => ({ kind: "guest", token: randomBytes(32).toString("base64url") });
const digest = (access) => `\\x${createHash("sha256").update(access.token).digest("hex")}`;
const alice = { kind: "signed-in", jwt: "fictional-alice" };
const blake = { kind: "signed-in", jwt: "fictional-blake" };
let signedIn;

async function guestCase() {
  const access = guestAccess();
  const { sampleCaseId: id } = await rpc("service_role", "select public.create_sample_guest($1, $2) as result", [digest(access), seed]);
  return { access, id };
}

before(async () => {
  const { rows: [settings] } = await pool.query(`select current_setting('server_version_num') as version,
    current_setting('listen_addresses') as listen, current_setting('server_encoding') as encoding,
    to_regclass('public.cases') as existing_cases`);
  assert.deepEqual([settings.version.slice(0, 2), settings.listen, settings.encoding, settings.existing_cases], ["17", "", "UTF8", null]);
  await pool.query(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create role sb30_migration_owner nologin;
    grant create on database postgres to sb30_migration_owner;
    grant create on schema public to sb30_migration_owner;
    create schema auth;
    create function auth.uid() returns text language sql stable set search_path = '' as $$
      select nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
    $$;
    grant usage on schema auth to anon, authenticated, service_role, sb30_migration_owner;
  `);
  for (const [index, ref] of refs.entries()) {
    const files = git("ls-tree", "-r", "--name-only", ref, "migrations/").split("\n")
      .filter((file) => /^migrations\/\d{14}_\w+\.sql$/.test(file)).sort();
    assert.equal(files.length, index === 0 ? 7 : 1);
    for (const file of files) await as("sb30_migration_owner", git("show", `${ref}:${file}`));
  }
  const migration = new URL("migrations/20261208203501_create_case_timeline_functions.sql", repo);
  await as("sb30_migration_owner", await readFile(migration, "utf8"));
  [signedIn] = await as("service_role", `insert into public.cases (user_id, type, title, hearing_date, details, consent_at)
    values ($1, 'LTB_T6', 'Fictional case', '2099-06-01', '{"fileNumber":"SAMPLE","privateKey":"fixture"}', statement_timestamp()) returning id`, [alice.jwt]);
});

after(async () => pool.end());

const event = { date: "2026-12-02", what: "Tenant follow-up", source: "user", approved: true, exhibitNumber: 2 };

test("guest reads return the exact CaseRes shape, chronological seed and static exhibit files", async () => {
  const guest = await guestCase();
  const response = await readCase(transport, guest.access, guest.id);
  assert.equal(response.status, 200);
  const { id, deleteAfter, canExtendDelete, exhibits, timeline, rounds, ...sampleCase } = response.body;
  assert.equal(id, guest.id);
  assert.equal(new Date(deleteAfter).toISOString(), deleteAfter);
  assert.equal(canExtendDelete, false);
  assert.deepEqual(sampleCase, seed.case);
  assert.deepEqual(exhibits.map(({ id, ...exhibit }) => exhibit), seed.exhibits.map(({ number, title, date, file }) => ({
    number, title, date, status: "read", fileUrl: file,
  })));
  assert.deepEqual(timeline.map(({ id, ...event }) => event), seed.events.map((event) => ({ ...event, source: "ai", approved: false })));
  assert.deepEqual(rounds, []);
});

test("signed-in reads use RLS and project only API fields, including zero clarity", async () => {
  const [exhibit] = await as("service_role", "insert into public.exhibits (case_id, title) values ($1, 'Signed-in exhibit') returning id", [signedIn.id]);
  await as("service_role", "update public.exhibits set s3_key = $1, masked_text = 'Fixture private text' where id = $2",
    [`cases/${alice.jwt}/${signedIn.id}/exhibits/${exhibit.id}.pdf`, exhibit.id]);
  const [metric] = await as("service_role", "insert into public.metrics (case_type, round_index, clarity) values ('LTB_T6', 1, 0) returning id");
  const [later] = await as("service_role", "insert into public.rounds (case_id, mode) values ($1, 'typed') returning id, started_at", [signedIn.id]);
  const { rows: [earlier] } = await pool.query(`insert into public.rounds
    (case_id, mode, started_at, closed_at, clarity, checks, highlights, metrics_id)
    values ($1, 'typed', '2026-01-01T00:00:00Z', '2026-01-01T00:01:00Z', 0,
      '{"dates":0,"exhibits":0,"answers":0,"time":0}', '[]', $2) returning id, started_at`, [signedIn.id, metric.id]);

  const read = await readCase(transport, alice, signedIn.id);
  assert.equal(read.status, 200);
  assert.deepEqual(read.body.details, { fileNumber: "SAMPLE" });
  assert.equal(read.body.canExtendDelete, true);
  assert.deepEqual(read.body.exhibits, [{ id: exhibit.id, number: 1, title: "Signed-in exhibit", status: "uploaded" }]);
  assert.deepEqual(read.body.rounds, [
    { id: earlier.id, startedAt: earlier.started_at.toISOString(), clarity: 0 },
    { id: later.id, startedAt: later.started_at.toISOString() },
  ]);
  assert.equal((await readCase(transport, blake, signedIn.id)).status, 404);
  assert.equal(await rpc("service_role", "select public.read_case_snapshot($1) as result", [signedIn.id]), null);
});

test("guest reads and writes deny cross-case, signed-in and expired access", async () => {
  const first = await guestCase();
  const second = await guestCase();
  const expiredAccess = guestAccess();
  const { rows: [expired] } = await pool.query(`insert into public.cases (user_id, guest_token_hash, type, title, created_at)
    values (null, $1, 'LTB_T6', 'Expired sample', statement_timestamp() - interval '24 hours') returning id`, [digest(expiredAccess)]);
  assert.equal((await readCase(transport, alice, first.id)).status, 404);
  for (const [access, targetId] of [[first.access, second.id], [first.access, signedIn.id], [expiredAccess, expired.id], [first.access, randomUUID()]]) {
    assert.equal((await readCase(transport, access, targetId)).status, 404);
    assert.equal((await replaceTimeline(transport, access, targetId, { events: [] })).status, 404);
  }
  assert.equal((await readCase(transport, second.access, second.id)).body.timeline.length, 7);
});

test("guest replacement stores masked text, preserves approvals and accepts an empty timeline", async () => {
  const guest = await guestCase();
  const reversed = [event, { date: "2026-11-03", what: "Account number is 12345678. Exhibit 2 cost $148.20.", source: "ai", approved: false }];
  const saved = await replaceTimeline(transport, guest.access, guest.id, { events: reversed });
  assert.equal(saved.status, 200);
  const { timeline } = saved.body;
  assert.deepEqual(timeline.map(({ id, ...item }) => item), [
    { ...reversed[1], what: "Account number is [hidden]. Exhibit 2 cost $148.20." }, event,
  ]);
  const { rows } = await pool.query("select what, approved from public.events where case_id = $1 order by event_date", [guest.id]);
  assert.deepEqual(rows, timeline.map(({ what, approved }) => ({ what, approved })));
  assert.deepEqual((await readCase(transport, guest.access, guest.id)).body.timeline, timeline);
  assert.deepEqual(await replaceTimeline(transport, guest.access, guest.id, { events: [] }), { status: 200, body: { timeline: [] } });
  assert.deepEqual((await readCase(transport, guest.access, guest.id)).body.timeline, []);
});

test("malformed and cross-case exhibits or a failed database insert leave every original event intact", async () => {
  const guest = await guestCase();
  const other = await guestCase();
  const [{ number, id }] = await as("service_role", "insert into public.exhibits (case_id, title) values ($1, 'Extra exhibit') returning number, id", [other.id]);
  const original = (await readCase(transport, guest.access, guest.id)).body.timeline;
  assert.equal((await replaceTimeline(transport, guest.access, guest.id, { events: [event, { ...event, exhibitNumber: number }] })).status, 400);
  assert.equal((await replaceTimeline(transport, guest.access, guest.id, { events: [event, { ...event, exhibitId: id }] })).status, 400);
  assert.equal((await replaceTimeline(transport, guest.access, guest.id, { events: [event, { ...event, date: "2026-11-31" }] })).status, 400);
  await assert.rejects(transport.replaceAsGuest({ case_id: guest.id, token_digest: digest(guest.access), events: [event, { ...event, source: "invalid" }] }), { code: "23514" });
  assert.deepEqual((await readCase(transport, guest.access, guest.id)).body.timeline, original);
});

test("concurrent replacements leave one complete timeline", async () => {
  const guest = await guestCase();
  const inputs = ["First request", "Second request"].map((label) => ({ events: [
    { ...event, what: `${label} A` }, { ...event, what: `${label} B`, date: "2026-12-03" },
  ] }));
  const results = await Promise.all(inputs.map((input) => replaceTimeline(transport, guest.access, guest.id, input)));
  assert.ok(results.every((result) => result.status === 200 && result.body.timeline.length === 2));
  const final = (await readCase(transport, guest.access, guest.id)).body.timeline;
  assert.ok(results.some((result) => JSON.stringify(result.body.timeline) === JSON.stringify(final)));
});

test("browser roles cannot invoke the writer or mutate the events table", async () => {
  const guest = await guestCase();
  const args = [guest.id, digest(guest.access), "[]"];
  for (const role of ["anon", "authenticated"]) {
    await assert.rejects(as(role, "select public.replace_guest_timeline($1, $2, $3)", args, alice.jwt), { code: "42501" });
    await assert.rejects(as(role, "delete from public.events where case_id = $1", [signedIn.id], alice.jwt), { code: "42501" });
  }
  await assert.rejects(as("anon", "select public.read_case_snapshot($1)", [guest.id]), { code: "42501" });
  assert.equal((await replaceTimeline(transport, alice, signedIn.id, { events: [event] })).status, 403);
});
