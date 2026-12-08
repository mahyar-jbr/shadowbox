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
- The five case-facing tables grant authenticated reads only. Child policies look up their parent through RLS. `anon` gets no access. The server-only service role retains its existing guest and purge scope.

See the [Amplify Data API role documentation](https://docs.aws.amazon.com/amplify/latest/userguide/backend-keys.html) and [RLS guidance](https://docs.aws.amazon.com/amplify/latest/userguide/backend-rls.html).

### Direct Data API review

The browser and Hono both use the user's JWT, which the Data API maps to `authenticated`. RLS can determine who owns a row, but it cannot prove the request passed through Hono.

| Table | What a direct write could bypass |
|---|---|
| `cases` | Consent, masking and case validation. Direct deletion also cascades through SQL without removing the S3 folder. |
| `exhibits` | Upload validation, masking, and control of file keys and read status. Direct deletion can remove the file's database record without cleaning up S3. |
| `events` | Masking and the timeline replacement workflow, including approval of input for practice. |
| `rounds` | Start and close validation, approved-timeline checks, round limits and the transcript used for scoring. |
| `turns` | Masking, hearing guards, saved reply integrity and replay protection. Deleting a user row also frees its retry ID. |

The follow-up migration keeps owner-scoped reads and revokes authenticated write grants and policies on these tables. This also blocks a Hono writer using the same JWT until a trusted write path is agreed. There is no new service-role grant or signed-in service-role fallback.

### S3 key boundary

An exhibit key, when present, must exactly match `cases/<ownerId>/<caseId>/exhibits/<exhibitId>.<ext>`. The trigger checks the actual parent owner and both row IDs, admits only a safe single-segment owner and supported extensions, rejects keys on guest exhibits, and prevents rebinding a populated key. For a trusted upload, allocate the exhibit first and use the returned ID to bind the key. Existing rows with noncanonical keys stop the migration for investigation.

When wiring uploads, downloads, reads and deletion, Hono must authorize the case and derive the key from validated, trusted IDs. Reject any stored key that differs and never use a request-supplied key, bucket, URL or prefix as S3 authority. For deletion, derive the exact case prefix, including its trailing slash, and verify successful storage cleanup before deleting the database case. These HTTP and S3 checks belong to the respective routes and remain unimplemented here.

### Decisions for Mahyar's agreement before integration

- **Trusted signed-in writes.** Preserve user JWTs and RLS for reads. Review narrowly scoped mutation functions with owner and expiry checks against `auth.uid()` plus a server-only proof that binds the authorized operation and inputs to Hono. A function callable with the browser JWT alone could be invoked directly. Agree on the trust mechanism and grants before enabling any signed-in mutation path. The draft ships no mutation RPC and leaves the shared contract and architecture document unchanged.
- **Score and feedback.** Keep the unique `metrics_id` on the private round. It is an association while the round exists. Deleting the round or case removes the link and leaves a metric with no user, case or round ID. An authorized scoring transaction should lock the round and either return the existing score or save one metric and its immutable score link together. An authorized feedback transaction should resolve the supplied ID through its owned, unexpired round and update only structured answers. Guest operations must also check the case's token digest. A metric UUID is an identifier, not a credential.
- **Survey text.** Number masking does not remove names, addresses or identifying narratives. Indefinite retention should apply only to structured survey metrics. The draft blocks writes of non-null `metrics.comment` and leaves the contract untouched pending agreement. Agree either to stop collecting the optional comment and update the contract, or to keep comments in separate private storage with a bounded lifetime and case deletion. Never include them in the indefinitely retained metrics.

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
