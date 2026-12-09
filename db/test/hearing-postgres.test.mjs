// Real PostgreSQL, in a private disposable cluster, with fixture Data API roles.
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { after, before, test } from "node:test";
import { pathToFileURL } from "node:url";
import { LIMITS } from "../../api/contract.ts";

const socket = process.env.SB31_PG_SOCKET;
const driver = process.env.SB31_PG_DRIVER;
if (!socket || !isAbsolute(socket) || !/\/shadowbox-sb31\.\w+\/socket$/.test(socket) ||
  !driver || !isAbsolute(driver)) throw new Error("Set the disposable SB-31 socket and pg driver.");
const { default: { Pool } } = await import(pathToFileURL(driver));
const pool = new Pool({ host: socket, database: "postgres", user: "sb31_test_admin", max: 12 });
const roles = new Set(["anon", "authenticated", "service_role", "sb31_migration_owner"]);
const proof = randomBytes(32).toString("hex");
const hash = (text) => createHash("sha256").update(text).digest();

async function as(role, sql, params = [], userId = null) {
  assert(roles.has(role));
  const connection = await pool.connect();
  try {
    await connection.query("begin");
    await connection.query(`set local role ${role}`);
    await connection.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId })]);
    const result = await connection.query(sql, params);
    await connection.query("commit");
    return result.rows;
  } catch (error) {
    await connection.query("rollback");
    throw error;
  } finally {
    connection.release();
  }
}

const alice = { role: "authenticated", userId: "fictional-alice", proof };
const bob = { ...alice, userId: "fictional-bob" };
const guest = () => ({ role: "service_role", digest: hash(randomUUID()) });
const rpc = async (caller, sql, params) => (await as(caller.role, sql, params, caller.userId))[0].value;

async function makeCase(caller, approved = true) {
  const { rows: [{ id }] } = await pool.query(`insert into public.cases (user_id, guest_token_hash, type, title, consent_at)
    values ($1,$2,'LTB_T6','Fictional hearing',case when $1::text is not null then statement_timestamp() end) returning id`,
  [caller.userId ?? null, caller.digest ?? null]);
  await pool.query(`insert into public.events (case_id,event_date,what,source,approved)
    values ($1,'2026-12-02','Fictional approved fact','user',$2)`, [id, approved]);
  return id;
}

const opening = {
  next: { turn: "answer", timeLimitSec: 60 }, phase: "roll_call", roundDone: false, guard: null,
  replies: [{ seq: 1, speaker: "adjudicator", questionId: "fixture.first", text: "Fictional opening." }],
};
const answerStep = (seq, roundDone = false) => ({
  ...opening, roundDone, ...(roundDone ? { next: null } : {}),
  replies: [{ seq, speaker: "other_side", questionId: "fixture.bank.reply", text: "Fictional reply." }],
});
const start = (caller, caseId, step = opening) => rpc(caller,
  "select public.start_hearing_round($1, $2, $3, token_digest => $4, p_proof => $5) as value",
  [caseId, "typed", JSON.stringify(step), caller.digest ?? null, caller.proof ?? null]);
const context = (caller, roundId, clientId) => rpc(caller, "select public.hearing_turn_context($1,$2,$3) as value",
  [roundId, clientId, caller.digest ?? null]);
const save = (caller, roundId, clientId, expected, step) => rpc(caller,
  "select public.save_hearing_turn($1,$2,$3,$4,$5, spoken_ms => $6, token_digest => $7, p_proof => $8) as value",
  [roundId, clientId, expected, "Fictional masked answer", JSON.stringify(step), 1200, caller.digest ?? null, caller.proof ?? null]);

before(async () => {
  const { rows: [settings] } = await pool.query(`select current_setting('server_version_num') as version,
    current_setting('listen_addresses') as listen, to_regclass('public.cases') as cases`);
  assert.deepEqual([settings.version.slice(0, 2), settings.listen, settings.cases], ["17", "", null]);
  await pool.query(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create role sb31_migration_owner nologin;
    grant create on database postgres to sb31_migration_owner;
    grant create on schema public to sb31_migration_owner;
    create schema auth;
    create function auth.uid() returns text language sql stable set search_path = '' as $$
      select nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
    $$;
    grant usage on schema auth to anon, authenticated, service_role, sb31_migration_owner;
  `);
  const directory = new URL("../../migrations/", import.meta.url);
  for (const file of (await readdir(directory)).filter((file) => /^\d{14}_\w+\.sql$/.test(file)).sort()) {
    await as("sb31_migration_owner", await readFile(new URL(file, directory), "utf8"));
  }
  await as("sb31_migration_owner", "insert into private.write_proof (hash) values ($1)", [hash(proof)]);
});
after(() => pool.end());

test("guest opens count atomically under concurrency and unapproved cases cannot open", async () => {
  const owner = guest();
  const caseId = await makeCase(owner, false);
  assert.equal((await start(owner, caseId)).status, "unapproved");
  await pool.query("update public.events set approved = true where case_id = $1", [caseId]);
  const attempts = await Promise.all(Array.from({ length: 9 }, () => start(owner, caseId)));
  assert.equal(attempts.filter((result) => result.status === "saved").length, LIMITS.roundsPerGuestToken);
  assert.equal(attempts.filter((result) => result.status === "guest_limit").length, 4);
  assert.equal(await start(guest(), caseId), null);
  const { rows: [{ count }] } = await pool.query("select count(*)::integer from public.rounds where case_id = $1", [caseId]);
  assert.equal(count, LIMITS.roundsPerGuestToken);

  const expired = guest();
  const { rows: [{ id: expiredCase }] } = await pool.query(`
    insert into public.cases (guest_token_hash, type, title, created_at)
    values ($1, 'LTB_T6', 'Fictional expired hearing', statement_timestamp() - interval '24 hours')
    returning id`, [expired.digest]);
  const { rows: [{ id: expiredRound }] } = await pool.query(
    "insert into public.rounds (case_id, mode) values ($1, 'typed') returning id", [expiredCase]);
  assert.equal(await start(expired, expiredCase), null);
  assert.equal(await context(expired, expiredRound, randomUUID()), null);
  assert.equal(await save(expired, expiredRound, randomUUID(), 0, answerStep(2)), null);
});

test("signed-in reads and writes are owner scoped and missing or incorrect proofs fail", async () => {
  const caseId = await makeCase(alice);
  for (const caller of [{ ...alice, proof: undefined }, { ...alice, proof: randomBytes(32).toString("hex") }]) {
    await assert.rejects(start(caller, caseId), { code: "42501" });
  }
  await assert.rejects(start({ role: "anon" }, caseId), { code: "42501" });
  assert.equal(await start(bob, caseId), null);
  assert.equal(await start(guest(), caseId), null);
  const { response: { roundId } } = await start(alice, caseId);
  const clientId = randomUUID();
  assert.equal(await context(bob, roundId, clientId), null);
  assert.equal(await save(bob, roundId, clientId, 1, answerStep(3)), null);
  assert.equal(await save(guest(), roundId, clientId, 1, answerStep(3)), null);
  await assert.rejects(save({ ...alice, proof: undefined }, roundId, clientId, 1, answerStep(3)), { code: "42501" });
  assert.deepEqual((await context(alice, roundId, clientId)).turns, opening.replies);
});

test("a stale transcript cannot commit, duplicate IDs replay after close, and failed replies roll back the user turn", async () => {
  const owner = guest();
  const { response: { roundId } } = await start(owner, await makeCase(owner));
  const clientId = randomUUID();
  assert.equal((await save(owner, roundId, clientId, 0, answerStep(2))).status, "changed");
  await assert.rejects(save(owner, roundId, clientId, 1, answerStep(2)), { code: "23505" });
  assert.deepEqual((await context(owner, roundId, clientId)).turns, opening.replies);
  const receipts = await Promise.all(Array.from({ length: 4 }, (_, i) => {
    const step = answerStep(3, true);
    step.replies[0].text = `Fictional competing reply ${i}.`;
    return save(owner, roundId, clientId, 1, step);
  }));
  assert(receipts.every((result) => result.status === "saved" && result.response.roundDone));
  assert.deepEqual(receipts, Array(4).fill(receipts[0]));
  assert.deepEqual(await context(owner, roundId, clientId), receipts[0]);
  assert.equal((await context(owner, roundId, randomUUID())).status, "closed");
  const { rows } = await pool.query("select seq, speaker, question_id, bank_item_id from public.turns where round_id = $1 order by seq", [roundId]);
  assert.deepEqual(rows, [
    { seq: 1, speaker: "adjudicator", question_id: "fixture.first", bank_item_id: null },
    { seq: 2, speaker: "user", question_id: null, bank_item_id: null },
    { seq: 3, speaker: "other_side", question_id: null, bank_item_id: "fixture.bank.reply" },
  ]);
});

test("simultaneous distinct IDs can save only one answer to the same sequence", async () => {
  const { response: { roundId } } = await start(alice, await makeCase(alice));
  const ids = [randomUUID(), randomUUID()];
  const receipts = await Promise.all(ids.map((id) => save(alice, roundId, id, 1, answerStep(3))));
  assert.deepEqual(receipts.map(({ status }) => status).sort(), ["changed", "saved"]);
  const { rows } = await pool.query(
    "select seq, client_turn_id from public.turns where round_id = $1 order by seq", [roundId]);
  assert.deepEqual(rows, [
    { seq: 1, client_turn_id: null },
    { seq: 2, client_turn_id: ids[receipts.findIndex(({ status }) => status === "saved")] },
    { seq: 3, client_turn_id: null },
  ]);
});

test("the database closes at the contract turn limit even if an incoming AI step stays open", async () => {
  const { response: { roundId } } = await start(alice, await makeCase(alice));
  let receipt;
  for (let i = 0; i < LIMITS.userTurnsPerRound; i++) {
    receipt = (await save(alice, roundId, randomUUID(), 2 * i + 1, answerStep(2 * i + 3))).response;
  }
  assert.equal(receipt.roundDone, true);
  assert.equal(receipt.next, null);
  assert.equal((await save(alice, roundId, randomUUID(), 41, answerStep(43))).status, "closed");
});
