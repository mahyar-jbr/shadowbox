# Rounds and turns (SB-31)

`POST /rounds` opens a typed or voice round, optionally at a specific hearing phase. It requires an owned, unexpired case with an approved timeline event. The hearing gets approved events and exhibit numbers, titles and dates. It receives no exhibit file content, storage keys or case notes. The API calls the existing code-based AI module locally and uses its Nova adapter in Lambda. The existing tenant maintenance bank supplies the hearing.

`POST /turn` accepts a UUID retry ID, up to 4,000 UTF-16 code units of text and optional mic time up to 15 minutes. Both routes limit requests to 32 KiB and return `Cache-Control: no-store`. Text is masked before the AI sees it or PostgreSQL stores it.

The case lock enforces five rounds per guest token, including simultaneous openings. The signed-in per-day and guest IP and global limits remain with SB-54. For turns, the API reads the saved sequence, calls the AI, then asks PostgreSQL to commit against that sequence. The database holds its round lock only while checking and writing. If a different submission advances the transcript, the stale request returns HTTP 409 and the rehearsal screen offers a fresh round. The user row, replies, phase and saved response commit together. Duplicate IDs return that response even after closure. Adjudicator question IDs and other-side bank item IDs let the engine reconstruct the hearing from the transcript. A round closes when the AI completes it or the saved user reaches 20 turns.

Signed-in mutations use D79 JWT verification and D77 proof authorization in the invoker RPCs. Guest operations use the branch-scoped SigV4 role and check digest, case ownership and expiry in PostgreSQL. Neither route returns scores, metrics IDs or storage internals.

## Verification

Run the API suite for Hono transport and AI-input checks. The native suite creates local Data API fixture roles, applies all checked-out migrations and checks locks, quotas, question IDs, ownership, proofs, idempotency and rollback. Use a disposable PostgreSQL 17 Unix socket, with the `pg` driver installed outside the repository.

```sh
sb31_scratch=$(mktemp -d /tmp/shadowbox-sb31.XXXXXX)
mkdir -m 700 "$sb31_scratch/socket"
initdb -D "$sb31_scratch/data" -U sb31_test_admin --auth-local=trust --auth-host=reject --locale=C --encoding=UTF8
pg_ctl -D "$sb31_scratch/data" -l "$sb31_scratch/postgres.log" \
  -o "-c listen_addresses='' -c unix_socket_directories=$sb31_scratch/socket -c unix_socket_permissions=0700" -w start
trap 'pg_ctl -D "$sb31_scratch/data" -m fast -w stop' EXIT
SB31_PG_SOCKET="$sb31_scratch/socket" \
  SB31_PG_DRIVER=/absolute/path/to/node_modules/pg/lib/index.js \
  node --test db/test/hearing-postgres.test.mjs
```

For HTTP verification, apply the checked-out schema to a fresh Finch-backed Amplify Gen 3 database. Start Hono with that loopback backend and a fictional D77 proof with its hash registered locally. Use fictional signed-in accounts and guest sessions to verify both routes and the saved transcript.

## Rollout

Keep SB-31 stacked on SB-30 until SB-29 and SB-30 are released. Then synchronize with main and retarget the PR. Confirm the SB-31 migration is applied before the hearing-enabled Lambda revision is promoted. On the hosted backend, smoke-test both routes with guest and signed-in sessions, including a turn through the Nova path. The Finch tests use the existing local engine, and the bundled Lambda check exercises opening and an advice referral without sending data to Nova.
