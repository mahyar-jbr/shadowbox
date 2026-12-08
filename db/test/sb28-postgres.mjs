// Run against a new, disposable standalone PostgreSQL 17 cluster. The fixtures
// model Gen 3's database roles and text auth.uid(), not its HTTP/JWT gateway.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { after, before, test } from "node:test";
import { pathToFileURL } from "node:url";

const socket = process.env.SB28_PG_SOCKET;
const driver = process.env.SB28_PG_DRIVER;
const port = Number(process.env.SB28_PG_PORT ?? 5432);
if (!socket || !isAbsolute(socket) || !/\/shadowbox-sb28\.[\w]+\/socket$/.test(socket) ||
  !driver || !isAbsolute(driver) || !Number.isInteger(port) || port < 1024 || port > 65535) {
  throw new Error("Set the disposable SB-28 Unix socket and pg driver paths. See migrations/README.md.");
}

const { default: { Client } } = await import(pathToFileURL(driver));
const database = `shadowbox_sb28_test_${randomUUID().replaceAll("-", "")}`;
const connect = async (db = database) => {
  const connection = new Client({ host: socket, port, database: db, user: "sb28_test_admin" });
  await connection.connect();
  return connection;
};
const schemaDir = new URL("../../migrations/", import.meta.url);
const roles = new Set(["anon", "authenticated", "service_role", "sb28_migration_owner"]);
const alice = "fictional-alice";
const blake = "fictional-blake";
const checks = { dates: 20, exhibits: 20, answers: 20, time: 20 };
const digest = (value) => createHash("sha256").update(value).digest();
let db;
let primary;
let neighbour;
let previousServiceGrants;

const storageKey = (owner, caseId, exhibitId, extension = "pdf") =>
  `cases/${owner}/${caseId}/exhibits/${exhibitId}.${extension}`;

async function as(role, subject, operation, conn = db) {
  assert(roles.has(role));
  await conn.query("begin");
  try {
    await conn.query(`set local role ${role}`);
    await conn.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify(subject ? { sub: subject, role } : { role }),
    ]);
    const result = await operation(conn);
    await conn.query("commit");
    return result;
  } catch (error) {
    await conn.query("rollback");
    throw error;
  }
}

const queryAs = (role, subject, sql, args) => as(role, subject, (conn) => conn.query(sql, args));
const ownerQuery = (sql, args) => queryAs("authenticated", alice, sql, args);
const serviceQuery = (sql, args) => queryAs("service_role", undefined, sql, args);
const rejectsAs = (role, subject, sql, args, code = "42501") =>
  assert.rejects(queryAs(role, subject, sql, args), { code });
const rejectsService = (sql, args, code = "42501") => rejectsAs("service_role", undefined, sql, args, code);
const single = (result) => {
  assert.equal(result.rows.length, 1);
  return result.rows[0];
};
// Exercise the existing server grants to prepare fixtures, not a proposed Hono write path.
const caseFor = async (subject) => single(await serviceQuery(`
  insert into public.cases (user_id, type, title, consent_at)
  values ($1, 'LTB_T6', 'Fictional case', statement_timestamp()) returning *
`, [subject]));
const exhibitFor = async (caseId) => single(await serviceQuery(`
  insert into public.exhibits (case_id, title) values ($1, 'Fictional photo') returning *
`, [caseId]));
const roundFor = async (caseId) => single(await serviceQuery(`
  insert into public.rounds (case_id, mode) values ($1, 'typed') returning *
`, [caseId]));

async function serviceGrants() {
  const result = await db.query(`
    select table_name, '' as column_name, privilege_type
      from information_schema.role_table_grants where table_schema = 'public' and grantee = 'service_role'
    union all
    select table_name, column_name, privilege_type
      from information_schema.column_privileges where table_schema = 'public' and grantee = 'service_role'
    order by table_name, column_name, privilege_type
  `);
  return result.rows;
}

before(async () => {
  const admin = await connect("postgres");
  try {
    assert.equal(single(await admin.query("show server_version_num")).server_version_num.slice(0, 2), "17");
    assert.equal(single(await admin.query("show server_encoding")).server_encoding, "UTF8");
    // Managed role stand-ins are created only in this disposable cluster.
    await admin.query(`
      do $$
      begin
        if not exists (select 1 from pg_roles where rolname = 'anon') then
          create role anon nologin nobypassrls;
          create role authenticated nologin nobypassrls;
          create role service_role nologin bypassrls;
          create role sb28_migration_owner nologin nobypassrls;
        end if;
      end
      $$;
    `);
    await admin.query(`create database ${database}`);
  } finally {
    await admin.end();
  }

  db = await connect();
  await db.query(`
    grant create on database ${database} to sb28_migration_owner;
    grant create on schema public to sb28_migration_owner;
    create schema auth;
    create function auth.uid() returns text language sql stable set search_path = '' as $$
      select nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
    $$;
    revoke all on function auth.uid() from public;
    grant usage on schema auth to anon, authenticated, service_role, sb28_migration_owner;
    grant execute on function auth.uid() to anon, authenticated, service_role, sb28_migration_owner;
  `);
  const migrations = (await readdir(schemaDir)).filter((name) => /^\d{14}_\w+\.sql$/.test(name)).sort();
  const reviewMigration = migrations.pop();
  assert.equal(migrations.length, 6);
  assert.match(reviewMigration, /_enforce_server_write_boundaries\.sql$/);
  for (const name of migrations) {
    const sql = await readFile(new URL(name, schemaDir), "utf8");
    await as("sb28_migration_owner", undefined, (conn) => conn.query(sql));
  }
  previousServiceGrants = await serviceGrants();
  const hardening = await readFile(new URL(reviewMigration, schemaDir), "utf8");

  // Verify the additive migration rejects both legacy cases before applying it
  // to the clean schema. Each attempted upgrade rolls back its fictional rows.
  await assert.rejects(as("sb28_migration_owner", alice, async (tx) => {
    const c = single(await tx.query(`
      insert into public.cases (type, title, consent_at) values ('LTB_T6', 'Fictional legacy', now()) returning id
    `));
    await tx.query(`
      insert into public.exhibits (case_id, title, s3_key) values ($1, 'Legacy fixture', 'legacy/unsafe.pdf')
    `, [c.id]);
    await tx.query(hardening);
  }), { code: "23514", message: /noncanonical storage keys/ });
  await assert.rejects(as("sb28_migration_owner", undefined, async (tx) => {
    await tx.query(`
      insert into public.metrics (case_type, round_index, clarity, comment)
      values ('LTB_T6', 1, 70, 'Fictional legacy survey text')
    `);
    await tx.query(hardening);
  }), { code: "23514", constraint: "metrics_no_retained_comment" });
  await as("sb28_migration_owner", undefined, (conn) => conn.query(hardening));

  async function fixture(subject) {
    const c = await caseFor(subject);
    const e = await exhibitFor(c.id);
    const event = single(await serviceQuery(`
      insert into public.events (case_id, event_date, what, exhibit_id, source)
      values ($1, '2026-11-03', 'The fictional tenant called.', $2, 'user') returning *
    `, [c.id, e.id]));
    const r = await roundFor(c.id);
    const t = single(await serviceQuery(`
      insert into public.turns (round_id, seq, speaker, question_id, text)
      values ($1, 1, 'adjudicator', 't6.test.open', 'Fictional prompt') returning *
    `, [r.id]));
    return { c, e, event, r, t };
  }
  primary = await fixture(alice);
  neighbour = await fixture(blake);
});

after(async () => { await db?.end(); });

test("all migrations apply as a non-superuser, reject invalid legacy data and retain RLS", async () => {
  const result = await db.query(`
    select relname, relrowsecurity from pg_class
    where relnamespace = 'public'::regnamespace and relkind = 'r' order by relname
  `);
  assert.deepEqual(result.rows.map((r) => r.relname), ["cases", "events", "exhibits", "metrics", "rounds", "turns"]);
  assert(result.rows.every((r) => r.relrowsecurity));
  assert.equal(single(await db.query("select has_schema_privilege('authenticated', 'shadowbox_private', 'usage') as allowed")).allowed, false);
  assert.equal(single(await db.query(`
    select has_function_privilege('authenticated', 'shadowbox_private.allocate_exhibit_number()', 'execute') as allowed
  `)).allowed, false);
  assert.equal(single(await db.query(`
    select has_function_privilege('authenticated', 'shadowbox_private.check_exhibit_storage_key()', 'execute') as allowed
  `)).allowed, false);
  assert.deepEqual(await serviceGrants(), previousServiceGrants.filter((p) =>
    !(p.table_name === "metrics" && p.column_name === "comment" && p.privilege_type === "UPDATE")));
});

test("owners can read and every direct Data API mutation is denied, even for owned rows", async () => {
  const ownerRows = [
    ["cases", primary.c.id, "title = 'Fictional retitle'"],
    ["exhibits", primary.e.id, "status = 'read'"],
    ["events", primary.event.id, "approved = true"],
    ["rounds", primary.r.id, "phase = 'questions'"],
    ["turns", primary.t.id, "text = 'Fictional revision'"],
  ];
  for (const [table, id, update] of ownerRows) {
    assert.equal((await ownerQuery(`select id from public.${table} where id = $1`, [id])).rowCount, 1);
    await rejectsAs("authenticated", alice, `update public.${table} set ${update} where id = $1`, [id]);
    await rejectsAs("authenticated", alice, `delete from public.${table} where id = $1`, [id]);
  }
  for (const [sql, args] of [
    ["insert into public.cases (type, title, consent_at) values ('LTB_T6', 'Unmasked input', now())", []],
    ["insert into public.exhibits (case_id, title, status) values ($1, 'Unchecked upload', 'read')", [primary.c.id]],
    ["insert into public.events (case_id, event_date, what, source, approved) values ($1, current_date, 'Unreviewed', 'user', true)", [primary.c.id]],
    ["insert into public.rounds (case_id, mode, phase) values ($1, 'typed', 'closing')", [primary.c.id]],
    ["insert into public.turns (round_id, seq, speaker, text) values ($1, 2, 'adjudicator', 'Forged reply')", [primary.r.id]],
  ]) {
    await rejectsAs("authenticated", alice, sql, args);
  }
  await rejectsAs("authenticated", alice,
    "update public.cases set hearing_date = current_date + 45, retention_extended = true where id = $1", [primary.c.id]);
  await rejectsAs("authenticated", alice, "update public.rounds set closed_at = now() where id = $1", [primary.r.id]);
  await rejectsAs("authenticated", alice,
    "update public.turns set step_result = '{\"roundDone\":true}' where id = $1", [primary.t.id]);

  for (const table of ["cases", "exhibits", "events", "rounds", "turns", "metrics"]) {
    for (const sql of [
      `select * from public.${table}`,
      `insert into public.${table} default values`,
      `update public.${table} set id = id`,
      `delete from public.${table}`,
    ]) await rejectsAs("anon", undefined, sql);
  }
});

test("cross-user reads see zero rows and inserts, updates and deletes cannot reach another user's records", async () => {
  const foreignRows = [
    ["cases", neighbour.c.id, "title = 'Denied'"],
    ["exhibits", neighbour.e.id, "title = 'Denied'"],
    ["events", neighbour.event.id, "approved = true"],
    ["rounds", neighbour.r.id, "phase = 'closing'"],
    ["turns", neighbour.t.id, "text = 'Denied'"],
  ];
  for (const [table, id, update] of foreignRows) {
    assert.equal((await ownerQuery(`select id from public.${table} where id = $1`, [id])).rowCount, 0);
    for (const sql of [
      `update public.${table} set ${update} where id = $1`,
      `delete from public.${table} where id = $1`,
    ]) await rejectsAs("authenticated", alice, sql, [id]);
  }
  for (const [sql, args] of [
    ["insert into public.cases (type, title, consent_at, user_id) values ('LTB_T6', 'Denied', now(), $1)", [blake]],
    ["insert into public.exhibits (case_id, title) values ($1, 'Denied')", [neighbour.c.id]],
    ["insert into public.events (case_id, event_date, what, source) values ($1, current_date, 'Denied', 'user')", [neighbour.c.id]],
    ["insert into public.rounds (case_id, mode) values ($1, 'typed')", [neighbour.c.id]],
    ["insert into public.turns (round_id, seq, speaker, text) values ($1, 2, 'adjudicator', 'Denied')", [neighbour.r.id]],
  ]) await rejectsAs("authenticated", alice, sql, args);
  assert.equal(single(await serviceQuery("select next_exhibit_number from public.cases where id = $1", [neighbour.c.id])).next_exhibit_number, 2);
});

test("even the existing service grants cannot rewrite owners, case links or exhibit numbers", async () => {
  for (const [table, id, change, value] of [
    ["cases", primary.c.id, "user_id", blake],
    ["cases", primary.c.id, "guest_token_hash", digest("guest fixture")],
    ["cases", primary.c.id, "next_exhibit_number", 1],
    ["cases", primary.c.id, "delete_after", new Date()],
    ["exhibits", primary.e.id, "case_id", neighbour.c.id],
    ["exhibits", primary.e.id, "number", 4],
    ["events", primary.event.id, "case_id", neighbour.c.id],
    ["rounds", primary.r.id, "case_id", neighbour.c.id],
    ["turns", primary.t.id, "round_id", neighbour.r.id],
  ]) await rejectsService(`update public.${table} set ${change} = $1 where id = $2`, [value, id]);
});

test("exhibit numbers stay unique across concurrent inserts and are not reused after deletion", async () => {
  const c = await caseFor(alice);
  const second = await connect();
  let exhibits;
  try {
    exhibits = await Promise.all([db, second].map((conn) => as("service_role", undefined, async (tx) =>
      single(await tx.query("insert into public.exhibits (case_id, title) values ($1, 'Fictional letter') returning *", [c.id])), conn)));
  } finally {
    await second.end();
  }
  assert.deepEqual(exhibits.map((e) => e.number).sort(), [1, 2]);
  await serviceQuery("delete from public.exhibits where case_id = $1 and number = 2", [c.id]);
  assert.equal((await exhibitFor(c.id)).number, 3);
  await rejectsService(
    "insert into public.exhibits (case_id, number, title) values ($1, 2, 'Denied')", [c.id]);
});

test("only a canonical owner, case and exhibit key can be bound, even through service_role", async () => {
  const a = await exhibitFor(primary.c.id);
  const aSecond = await exhibitFor(primary.c.id);
  const canonical = storageKey(alice, a.case_id, a.id);
  const foreignKey = storageKey(blake, neighbour.c.id, neighbour.e.id);
  const setKey = "update public.exhibits set s3_key = $1 where id = $2 returning s3_key";
  await rejectsAs("authenticated", alice, setKey, [canonical, a.id]);
  await rejectsAs("authenticated", alice,
    "insert into public.exhibits (case_id, title, s3_key) values ($1, 'Forged upload', $2)", [a.case_id, foreignKey]);
  await rejectsService(
    "insert into public.exhibits (case_id, title, s3_key) values ($1, 'Forged upload', $2)", [a.case_id, foreignKey], "23514");
  for (const key of [
    foreignKey,
    storageKey(blake, a.case_id, a.id),
    storageKey(alice, neighbour.c.id, a.id),
    storageKey(alice, a.case_id, aSecond.id),
    storageKey(alice, a.case_id, a.id, "svg"),
    `${canonical}/suffix`,
    `/${canonical}`,
    `cases/${alice}/${a.case_id}/exhibits/../${a.id}.pdf`,
  ]) await rejectsService(setKey, [key, a.id], "23514");

  assert.equal(single(await serviceQuery(setKey, [canonical, a.id])).s3_key, canonical);
  assert.equal(single(await serviceQuery(setKey, [foreignKey, neighbour.e.id])).s3_key, foreignKey);
  assert.equal((await ownerQuery("select s3_key from public.exhibits where id = $1", [neighbour.e.id])).rowCount, 0);
  assert.equal(single(await ownerQuery("select s3_key from public.exhibits where id = $1", [a.id])).s3_key, canonical);
  await rejectsService(setKey, [storageKey(alice, a.case_id, a.id, "jpg"), a.id], "23514");
  await rejectsService(setKey, [null, a.id], "23514");
  assert.equal((await serviceQuery("update public.exhibits set status = 'read' where id = $1", [a.id])).rowCount, 1);

  const unsafeOwner = "fixture/../owner";
  const unsafeCase = await caseFor(unsafeOwner);
  const bad = await exhibitFor(unsafeCase.id);
  await rejectsService(setKey, [storageKey(unsafeOwner, unsafeCase.id, bad.id), bad.id], "23514");
});

test("a cross-case exhibit is rejected even with the same owner, and a deleted exhibit detaches its event", async () => {
  const c = await caseFor(alice);
  await rejectsService(`
    insert into public.events (case_id, event_date, what, exhibit_id, source)
    values ($1, current_date, 'Fictional note', $2, 'ai')
  `, [c.id, primary.e.id], "23503");
  await rejectsService(
    "update public.events set exhibit_id = $1 where id = $2", [neighbour.e.id, primary.event.id], "23503");
  assert.equal((await serviceQuery("delete from public.exhibits where id = $1", [primary.e.id])).rowCount, 1);
  const event = single(await ownerQuery("select case_id, exhibit_id from public.events where id = $1", [primary.event.id]));
  assert.deepEqual(event, { case_id: primary.c.id, exhibit_id: null });
});

test("exhibit text limits count UTF-8 characters and invalid enum values are rejected", async () => {
  const e = await exhibitFor(primary.c.id);
  const update = "update public.exhibits set masked_text = $1 where id = $2 returning char_length(masked_text) as size";
  assert.equal(single(await serviceQuery(update, ["é".repeat(1500), e.id])).size, 1500);
  await rejectsService(update, ["é".repeat(1501), e.id], "23514");
  await rejectsService(
    "update public.exhibits set status = 'unexpected' where id = $1", [e.id], "23514");
  await rejectsService(
    "insert into public.rounds (case_id, mode) values ($1, 'unexpected')", [primary.c.id], "23514");
});

test("duplicate retry IDs and turn sequence numbers are rejected within a round", async () => {
  const retry = randomUUID();
  const r = await roundFor(primary.c.id);
  const another = await roundFor(primary.c.id);
  const sql = `insert into public.turns (round_id, seq, speaker, text, client_turn_id, step_result)
    values ($1, $2, 'user', 'Fictional answer', $3, $4) returning client_turn_id, step_result`;
  const step = { replies: [], guard: null, roundDone: false };
  assert.deepEqual(single(await serviceQuery(sql, [r.id, 1, retry, step])), { client_turn_id: retry, step_result: step });
  await rejectsService(sql, [r.id, 2, retry, step], "23505");
  await rejectsService(sql, [r.id, 1, randomUUID(), step], "23505");
  assert.equal(single(await serviceQuery(sql, [another.id, 1, retry, step])).client_turn_id, retry);
  await rejectsService(
    "insert into public.turns (round_id, seq, speaker, text) values ($1, 2, 'user', 'Missing retry ID')", [r.id], "23514");
  await rejectsService(`
    insert into public.turns (round_id, seq, speaker, text, question_id) values ($1, 2, 'other_side', 'Fictional', 't6.test.open')
  `, [r.id], "23514");
});

test("guests use distinct digests and 24-hour deadlines under scoped service lookups", async () => {
  const hashes = [digest("fictional guest one"), digest("fictional guest two")];
  const guestSql = `insert into public.cases (user_id, guest_token_hash, type, title)
    values (null, $1, 'LTB_T6', 'Fictional sample')
    returning id, extract(epoch from delete_after - created_at)::integer as lifetime, consent_at`;
  const guests = [
    single(await serviceQuery(guestSql, [hashes[0]])),
    single(await serviceQuery(guestSql, [hashes[1]])),
  ];
  assert.notEqual(guests[0].id, guests[1].id);
  assert(guests.every((g) => g.lifetime === 86_400 && g.consent_at === null));
  await rejectsAs("service_role", undefined, guestSql, [hashes[0]], "23505");
  await rejectsAs("service_role", undefined, guestSql, [Buffer.from("invalid digest")], "23514");
  const guestExhibit = single(await serviceQuery(
    "insert into public.exhibits (case_id, title) values ($1, 'Fictional guest file') returning id, number", [guests[0].id]));
  assert.equal(guestExhibit.number, 1);
  await rejectsService("update public.exhibits set s3_key = $1 where id = $2",
    [storageKey(alice, guests[0].id, guestExhibit.id), guestExhibit.id], "23514");
  const visibleToGuest = (id, hash) => serviceQuery(
    "select id from public.cases where id = $1 and guest_token_hash = $2 and delete_after > statement_timestamp()", [id, hash]);
  assert.equal((await visibleToGuest(guests[0].id, hashes[0])).rowCount, 1);
  assert.equal((await visibleToGuest(guests[0].id, hashes[1])).rowCount, 0);
  assert.equal((await ownerQuery("select id from public.cases where id = $1", [guests[0].id])).rowCount, 0);
  await rejectsAs("service_role", undefined,
    "update public.cases set retention_extended = true where id = $1", [guests[0].id], "23514");
  const expiredHash = digest("fictional expired guest");
  const expired = single(await db.query(`
    insert into public.cases (user_id, guest_token_hash, type, title, created_at)
    values (null, $1, 'LTB_T6', 'Expired fictional guest', statement_timestamp() - interval '25 hours') returning id
  `, [expiredHash]));
  assert.equal((await visibleToGuest(expired.id, expiredHash)).rowCount, 0);
  assert.equal((await serviceQuery(
    "delete from public.cases where id = $1 and delete_after <= statement_timestamp()", [expired.id])).rowCount, 1);
});

test("signed-in retention starts at 30 days and extends once with a bounded Toronto deadline", async () => {
  const c = await caseFor(alice);
  assert.equal(c.delete_after - c.created_at, 30 * 86_400_000);
  await rejectsService(
    "update public.cases set retention_extended = true where id = $1", [c.id], "23514");
  const nearby = single(await serviceQuery(`
    update public.cases set hearing_date = (delete_after at time zone 'America/Toronto')::date + 5,
      retention_extended = true where id = $1
    returning retention_extended, delete_after = (hearing_date + 2)::timestamp at time zone 'America/Toronto' as correct
  `, [c.id]));
  assert.deepEqual(nearby, { retention_extended: true, correct: true });
  await rejectsService(
    "update public.cases set retention_extended = false where id = $1", [c.id], "23514");
  assert.equal(single(await serviceQuery(`
    update public.cases set hearing_date = hearing_date + 5, retention_extended = true where id = $1
    returning delete_after = (hearing_date - 3)::timestamp at time zone 'America/Toronto' as unchanged
  `, [c.id])).unchanged, true);
  const capped = await caseFor(alice);
  assert.equal(single(await serviceQuery(`
    update public.cases set hearing_date = (delete_after at time zone 'America/Toronto')::date + 40,
      retention_extended = true where id = $1
    returning delete_after = created_at + interval '1440 hours' as capped
  `, [capped.id])).capped, true);
  const expired = single(await db.query(`
    insert into public.cases (user_id, type, title, consent_at, created_at)
    values ($1, 'LTB_T6', 'Expired fictional case', now() - interval '31 days', now() - interval '31 days') returning id
  `, [alice]));
  assert.equal((await ownerQuery("select id from public.cases where id = $1", [expired.id])).rowCount, 0);
});

test("transactional score retries share one anonymous metric and case deletion preserves only that metric", async () => {
  const c = await caseFor(alice);
  const e = await exhibitFor(c.id);
  const event = single(await serviceQuery(`
    insert into public.events (case_id, event_date, what, exhibit_id, source)
    values ($1, current_date, 'Fictional timeline', $2, 'user') returning id
  `, [c.id, e.id]));
  const r = await roundFor(c.id);
  const t = single(await serviceQuery(`
    insert into public.turns (round_id, seq, speaker, text, client_turn_id)
    values ($1, 1, 'user', 'Fictional answer', $2) returning id
  `, [r.id, randomUUID()]));

  const save = (conn) => as("service_role", undefined, async (tx) => {
    const locked = single(await tx.query("select metrics_id from public.rounds where id = $1 for update", [r.id]));
    if (locked.metrics_id) return locked.metrics_id;
    const metric = single(await tx.query(`
      insert into public.metrics (case_type, round_index, clarity) values ('LTB_T6', 1, 80) returning id
    `));
    await tx.query(`update public.rounds set metrics_id = $1, clarity = 80, checks = $2,
      highlights = '[]', closed_at = statement_timestamp() where id = $3`, [metric.id, checks, r.id]);
    return metric.id;
  }, conn);

  const second = await connect();
  let metricId;
  try {
    const both = await Promise.all([save(db), save(second)]);
    assert.equal(both[0], both[1]);
    [metricId] = both;
  } finally {
    await second.end();
  }

  assert.equal(single(await serviceQuery("select count(*)::int as n from public.metrics")).n, 1);
  assert.equal(single(await ownerQuery("select metrics_id from public.rounds where id = $1", [r.id])).metrics_id, metricId);
  assert.equal((await queryAs("authenticated", blake, "select metrics_id from public.rounds where metrics_id = $1", [metricId])).rowCount, 0);
  for (const subject of [alice, blake]) {
    for (const sql of [
      "select * from public.metrics where id = $1",
      "update public.metrics set more_prepared = 5 where id = $1",
      "delete from public.metrics where id = $1",
    ]) await rejectsAs("authenticated", subject, sql, [metricId]);
    await rejectsAs("authenticated", subject,
      "insert into public.metrics (case_type, round_index, clarity) values ('LTB_T6', 1, 80)");
  }
  await rejectsAs("authenticated", alice, "update public.rounds set metrics_id = $1 where id = $2", [metricId, r.id]);
  await rejectsAs("service_role", undefined, `update public.rounds
    set metrics_id = null, clarity = null, checks = null, highlights = null where id = $1`, [r.id], "23514");
  const next = await roundFor(c.id);
  await rejectsAs("service_role", undefined,
    "update public.rounds set clarity = 80 where id = $1", [next.id], "23514");
  await rejectsAs("service_role", undefined, `update public.rounds set metrics_id = $1, clarity = 80, checks = $2,
    highlights = '[]', closed_at = statement_timestamp() where id = $3`, [metricId, checks, next.id], "23505");
  await rejectsAs("service_role", undefined, "update public.metrics set more_prepared = 6 where id = $1", [metricId], "23514");
  await rejectsService("update public.metrics set comment = 'Fictional narrative' where id = $1", [metricId]);
  await rejectsAs("sb28_migration_owner", undefined,
    "update public.metrics set comment = 'Fictional narrative' where id = $1", [metricId], "23514");
  assert.equal((await serviceQuery(
    "update public.metrics set more_prepared = 4, felt_like_advice = false where id = $1", [metricId])).rowCount, 1);

  assert.equal((await serviceQuery("delete from public.cases where id = $1", [c.id])).rowCount, 1);
  for (const [table, id] of [["cases", c.id], ["exhibits", e.id], ["events", event.id], ["rounds", r.id], ["turns", t.id]]) {
    assert.equal((await serviceQuery(`select id from public.${table} where id = $1`, [id])).rowCount, 0);
  }
  const retained = single(await serviceQuery("select * from public.metrics where id = $1", [metricId]));
  assert.deepEqual(Object.keys(retained).sort(), ["case_type", "clarity", "comment", "felt_like_advice", "id", "more_prepared", "round_index"]);
  assert.equal(retained.comment, null);
  assert.equal(retained.more_prepared, 4);
});
