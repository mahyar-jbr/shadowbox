# Database helpers

Shared data-layer helpers used before Shadowbox stores user text.

`mask.ts` exports `maskNumbers(text)`, a pure TypeScript function that replaces sensitive-number candidates with `[hidden]`. It has no dependencies and never logs its input. The API routes will call it before saving exhibit text, events, turns and feedback; the evidence reader already uses the same function as a second layer after Nova.

The unit tests live in `ai/test/mask.test.ts` so they run in the repository's existing TypeScript and Vitest setup.

## Sample guest sessions (SB-29)

`guest.ts` implements the service for `POST /guest`. It creates a 32-byte random token, sends its SHA-256 digest to the database, and returns the token, sample case ID and database expiry in `GuestRes`. The `create_sample_guest` Data API function inserts the case, six exhibits and seven unapproved events in one transaction. The expiry comes from SB-28's 24-hour retention trigger. Both guest functions use the caller's existing table privileges and grant execution only to the backend service role.

`ownsGuestCase` validates `X-Guest-Token` against the requested case ID and its active deadline in PostgreSQL. Use the same ownership and expiry predicate within protected queries or mutations when wiring guest routes. Sample exhibit rows have a null S3 key. After reading exhibits through an authorized guest case, resolve `fileUrl` from `sampleExhibitFile(number)`.

### Integration pending

After [PR #17](https://github.com/mahyar-jbr/shadowbox/pull/17) and [PR #55](https://github.com/mahyar-jbr/shadowbox/pull/55) land, wire the Hono route and back `GuestRpc` with server-side `POST /rest/rpc/<name>` calls to Amplify using the API stack's service-role authorization. Keep tokens, digests, headers and backend error details out of logs. Send the token response with `Cache-Control: no-store`. Keep guest and signed-in authentication paths separate. Expired credentials already fail authorization. Physical cleanup is tracked in SB-56.

### Verification

Run `node --test db/test/guest.test.ts` for the service tests. The native suite uses PostgreSQL 17, the `pg` Node driver installed outside the repo, and the seven SB-28 SQL files read directly from the reviewed Git commit. The suite creates fixture roles in a fresh cluster and needs no AWS credentials.

```sh
sb29_scratch=$(mktemp -d /tmp/shadowbox-sb29.XXXXXX)
mkdir -m 700 "$sb29_scratch/socket"
initdb -D "$sb29_scratch/data" -U sb29_test_admin --auth-local=trust --auth-host=reject --locale=C --encoding=UTF8
pg_ctl -D "$sb29_scratch/data" -l "$sb29_scratch/postgres.log" \
  -o "-c listen_addresses='' -c unix_socket_directories=$sb29_scratch/socket -c unix_socket_permissions=0700" -w start
trap 'pg_ctl -D "$sb29_scratch/data" -m fast -w stop' EXIT
SB29_PG_SOCKET="$sb29_scratch/socket" \
  SB29_PG_DRIVER=/absolute/path/to/node_modules/pg/lib/index.js \
  SB29_SCHEMA_REF=980a1414d1509963ecdb91cfbd774e33b690a1e1 \
  node --test db/test/guest-postgres.test.mjs
```
