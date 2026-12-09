// Real PostgreSQL with fixture roles and JWT claims. Use a fresh local cluster.
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { after, before, test } from "node:test";
import { pathToFileURL } from "node:url";
import { readCase, replaceTimeline } from "../case-timeline.ts";
import seed from "../../sample/seed.json" with { type: "json" };

const socket = process.env.SB30_PG_SOCKET;
const driver = process.env.SB30_PG_DRIVER;
if (!socket || !isAbsolute(socket) || !/\/shadowbox-sb30\.\w+\/socket$/.test(socket) ||
  !driver || !isAbsolute(driver)) {
  throw new Error("Set the private PostgreSQL socket and pg driver. See db/case-timeline.md.");
}
const { default: { Pool } } = await import(pathToFileURL(driver));
const pool = new Pool({ host: socket, database: "postgres", user: "sb30_test_admin", port: 5432 });
const schemaDir = new URL("../../migrations/", import.meta.url);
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
const proof = randomBytes(32).toString("hex");
const replaceWithProof = (jwt, { case_id, events }, writeProof) => rpc("authenticated",
  "select public.replace_case_timeline($1, $2, p_proof => $3) as result",
  [case_id, JSON.stringify(events), writeProof], jwt);
const transport = {
  readAsUser: (jwt, { case_id }) => rpc("authenticated", "select public.read_case_snapshot($1) as result", [case_id], jwt),
  readAsGuest: ({ case_id, token_digest }) => rpc("service_role", "select public.read_case_snapshot($1, $2) as result", [case_id, token_digest]),
  replaceAsGuest: ({ case_id, token_digest, events }) => rpc("service_role",
    "select public.replace_case_timeline($1, $2, token_digest => $3) as result", [case_id, JSON.stringify(events), token_digest]),
  replaceAsUser: (jwt, args) => replaceWithProof(jwt, args, proof),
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
  const files = (await readdir(schemaDir)).filter((file) => /^\d{14}_\w+\.sql$/.test(file)).sort();
  for (const file of files) await as("sb30_migration_owner", await readFile(new URL(file, schemaDir), "utf8"));
  await as("sb30_migration_owner", "insert into private.write_proof (hash) values ($1)", [createHash("sha256").update(proof).digest()]);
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
    { id: earlier.id, startedAt: earlier.started_at.toISOString(), clarity: 0, checks: { dates: 0, exhibits: 0, answers: 0, time: 0 } },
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

test("only a valid proof and the owner can replace a signed-in timeline", async () => {
  const guest = await guestCase();
  await assert.rejects(as("anon", "select public.replace_case_timeline($1, $2)", [guest.id, "[]"]), { code: "42501" });
  assert.equal(await replaceWithProof(alice.jwt, { case_id: guest.id, events: [] }, proof), null);
  const req = { events: [{ date: event.date, source: event.source, approved: event.approved, what: "Bank account number is 12345678." }] };
  for (const badProof of [null, randomBytes(32).toString("hex")]) {
    await assert.rejects(replaceWithProof(alice.jwt, { case_id: signedIn.id, ...req }, badProof), { code: "42501" });
  }
  assert.equal((await replaceTimeline(transport, blake, signedIn.id, req)).status, 404);
  const saved = await replaceTimeline(transport, alice, signedIn.id, req);
  assert.equal(saved.status, 200);
  assert.equal(saved.body.timeline[0].what, "Bank account number is [hidden].");
  assert.deepEqual(await as("authenticated", "delete from public.events where case_id = $1 returning id",
    [signedIn.id], alice.jwt), []);
  assert.deepEqual((await readCase(transport, alice, signedIn.id)).body.timeline, saved.body.timeline);
  await assert.rejects(as("anon", "select public.read_case_snapshot($1)", [guest.id]), { code: "42501" });
});
