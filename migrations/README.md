# Database migrations

Every change to the Postgres schema is a new SQL file in this folder. Gen 3 runs them in name order on every deploy, each in its own transaction, before the site builds. Locally, `aws amplifygen3 local run` applies any that are pending.

## Add one

```bash
aws amplifygen3 local migration create --description "create cases"
# writes migrations/<14-digit UTC timestamp>_create_cases.sql
aws amplifygen3 local migration apply
aws amplifygen3 local migration list   # nothing pending
```

Check a deployed environment with `aws amplifygen3 migration list --env production`.

## Rules

- **Never edit a file that has run.** The deploy fails with a checksum mismatch. Write a new file instead.
- **Names come from the command:** `<timestamp>_<description>.sql`. Any other `.sql` name here breaks every deploy.
- **Each table's migration also grants it, turns on row-level security and adds its policies**, using `(select auth.uid())` for the owner. A new table has no grants, so without them the Data API answers `permission denied`. Never turn row-level security off or use `using (true)` on private data.
- **Tables go in the `public` schema.** `amplify` and `auth` belong to Gen 3.
- **Only add.** A rollback moves the site back but not the database, and the free plan has no point-in-time restore. Before anything that drops or rewrites data, take a dump: `aws amplifygen3 db dump --env production --output-file before.sql` (keep it out of git).
- A failed migration stops the deploy, and the site keeps serving the previous version.

## SB-28 schema and access

- A case has one Better Auth user ID or one 32-byte SHA-256 digest of a high-entropy guest token. Signed-in inserts default to `auth.uid()` and require `consent_at`. Guest inserts use the server-only `service_role`, omit consent, and set `user_id` to null. Guest reads and writes must scope the case by the supplied token digest and an unexpired deadline (`delete_after > statement_timestamp()`) before resolving dependent IDs. That check belongs in the guest service, since the Amplify service role bypasses RLS.
- A case owns exhibits, events and rounds. Rounds own turns. Case and round deletion cascade. Removing an exhibit detaches its events, and the composite foreign key rejects exhibit references across cases. A private trigger atomically allocates exhibit numbers on the case row. Import sample exhibits in seed order and use the returned IDs and numbers for events.
- The database sets `delete_after` to 24 hours for guests and 30 days for signed-in cases. An eligible signed-in case can set `retention_extended = true` once. The trigger keeps it through the day after the hearing in Toronto, capped at 60 days after creation. Changing the hearing date later leaves the awarded deadline in place. RLS hides expired signed-in cases and their children while purge catches up.
- `turns.client_turn_id` is required on the user row and unique within its round. `turns.step_result` can hold the original masked API response. A future turn route saves the user row, reply rows and response snapshot in one transaction, and reads the stored response for retries. The responsibility for masking user and evidence text remains with the API.
- The five case-facing tables grant authenticated CRUD with column restrictions. Child policies look up their parent through RLS. Owner IDs, guest digests, primary and parent keys, numbering and deadlines are protected from direct writes. `anon` gets no access. The service role can perform guest operations and purge, and its credentials stay on the server.

See the [Amplify Data API role documentation](https://docs.aws.amazon.com/amplify/latest/userguide/backend-keys.html) and [RLS guidance](https://docs.aws.amazon.com/amplify/latest/userguide/backend-rls.html).

### Score and feedback design for agreement

The draft uses a private, unique `rounds.metrics_id` foreign key to a random metric UUID. The metric contains no user, case or round ID. The first completed score and link are fixed. Deleting the round or case removes the link, and the anonymous metric survives. Browser roles have no direct metrics privileges and cannot set the round's score link.

Before wiring SB-55, agree on the one-way link and the owner-checked score and feedback transactions. In the proposed flow, a score writer locks the authorized round, returns its existing score if present, or inserts one metric and saves the completed score and link in the same transaction. A feedback writer resolves the supplied `metricsId` through an owned, unexpired round before updating survey fields. For signed-in users these operations need a narrowly granted SQL function that checks `auth.uid()`, or an equivalent agreed mechanism. Guest writes need the same link and an explicit matching guest digest and case expiry check. A metric UUID alone grants no access. The draft adds no score or feedback RPC, and keeps the API contract and architecture document as they are.

### Standalone PostgreSQL verification

`db/test/sb28-postgres.mjs` applies the migrations in separate transactions on a fresh database, as a non-superuser migration owner. It tests real PostgreSQL 17 constraints, grants and RLS with fixture versions of Amplify's roles and `auth.uid()`. It does not test Better Auth, PostgREST or the Amplify migration runner. The guest tests exercise scoped SQL lookups under the bypassing service role and do not stand in for SB-29's route-level authorization tests.

Use a disposable Unix-socket-only PostgreSQL 17 cluster, never the socket of an existing database. With the PostgreSQL 17 binaries on `PATH`, from the repo root:

```bash
SB28_TMP=$(mktemp -d /tmp/shadowbox-sb28.XXXXXX)
mkdir "$SB28_TMP/socket"
initdb -D "$SB28_TMP/data" -U sb28_test_admin --auth-local=trust --auth-host=reject --locale=C --encoding=UTF8
pg_ctl -D "$SB28_TMP/data" -l "$SB28_TMP/postgres.log" \
  -o "-c listen_addresses='' -c unix_socket_directories='$SB28_TMP/socket' -c unix_socket_permissions=0700" -w start
npm install --ignore-scripts --prefix "$SB28_TMP" pg
SB28_PG_SOCKET="$SB28_TMP/socket" SB28_PG_DRIVER="$SB28_TMP/node_modules/pg/lib/index.js" \
  node --test db/test/sb28-postgres.mjs
pg_ctl -D "$SB28_TMP/data" -m fast -w stop
```

With the local Gen 3 backend available, apply the migrations there and verify the signed-in and signed-out Data API paths before review. The real `/health` integration depends on the Hono scaffold in SB-46.
