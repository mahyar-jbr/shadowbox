# Database helpers

Shared data-layer helpers used before Shadowbox stores user text.

`mask.ts` exports `maskNumbers(text)`, a pure TypeScript function that replaces sensitive-number candidates with `[hidden]`. It has no dependencies and never logs its input. The API routes will call it before saving exhibit text, events, turns and feedback; the evidence reader already uses the same function as a second layer after Nova.

The unit tests live in `ai/test/mask.test.ts` so they run in the repository's existing TypeScript and Vitest setup.

## Sample guest sessions (SB-29)

`guest.ts` implements the service for `POST /guest`. It creates a 32-byte random token, sends its SHA-256 digest to the database, and returns the token, sample case ID and database expiry in `GuestRes`. The `create_sample_guest` Data API function inserts the case, six exhibits and seven unapproved events in one transaction. The expiry comes from SB-28's 24-hour retention trigger. Both guest functions use the caller's existing table privileges and grant execution only to the backend service role.

`ownsGuestCase` validates `X-Guest-Token` against the requested case ID and its active deadline in PostgreSQL. Use the same ownership and expiry predicate within protected queries or mutations when wiring guest routes. Sample exhibit rows have a null S3 key. After reading exhibits through an authorized guest case, resolve `fileUrl` from `sampleExhibitFile(number)`.

### Hono and the Data API

The real Hono app calls the guest RPCs through the Amplify Data API. Its transport signs each request with SigV4 using the Lambda execution role's credentials and the backend's AWS Region. The route returns the newly generated token with `Cache-Control: no-store`, including on errors. It keeps tokens, digests and Data API error details out of logs. Local scripted mode continues to use its fixture service.

Deploy the verified SB-28 schema before merging SB-29. Coordinate deployment so the SB-29 guest RPC migration is applied on each backend before its Lambda promotes the guest route. The existing Lambda stack grants `amplifygen3:Connect` when its `BackendBranchArn` is configured. Verify that grant for the target backend before checking the deployed guest route. Expired guest credentials fail authorization immediately. Physical cleanup is tracked in SB-56. [SB-28 draft PR](https://github.com/mahyar-jbr/shadowbox/pull/55)

### Verification

Run `node --test db/test/guest.test.ts` for the service tests. The native suite uses PostgreSQL 17, the `pg` Node driver installed outside the repo, and the nine SB-28 SQL files read directly from the verified Git commit. Fetch the SB-28 branch first so the commit is available. The suite creates fixture roles in a fresh cluster and needs no AWS credentials.

```sh
sb29_scratch=$(mktemp -d /tmp/shadowbox-sb29.XXXXXX)
mkdir -m 700 "$sb29_scratch/socket"
initdb -D "$sb29_scratch/data" -U sb29_test_admin --auth-local=trust --auth-host=reject --locale=C --encoding=UTF8
pg_ctl -D "$sb29_scratch/data" -l "$sb29_scratch/postgres.log" \
  -o "-c listen_addresses='' -c unix_socket_directories=$sb29_scratch/socket -c unix_socket_permissions=0700" -w start
trap 'pg_ctl -D "$sb29_scratch/data" -m fast -w stop' EXIT
SB29_PG_SOCKET="$sb29_scratch/socket" \
  SB29_PG_DRIVER=/absolute/path/to/node_modules/pg/lib/index.js \
  SB29_SCHEMA_REF=99ff14b78ad9657f695d544d5c5ed2d4793d0458 \
  node --test db/test/guest-postgres.test.mjs
```

To exercise the real HTTP route, start a disposable Amplify Gen 3 backend using Finch. Give the disposable project all nine migrations from the verified SB-28 commit and the SB-29 guest migration. Keep those dependency copies outside the working tree. Use the loopback endpoint from the project's `amplify.local.json`. The local emulator accepts fictitious signing credentials.

```sh
cd api
env -u SHADOWBOX_API_MODE -u AWS_PROFILE -u AWS_SESSION_TOKEN \
  AWS_ACCESS_KEY_ID=local AWS_SECRET_ACCESS_KEY=local AWS_REGION=us-east-1 \
  AMPLIFY_BACKEND_URL=http://127.0.0.1:3001 npm run dev
```

Send `POST /guest` to `http://127.0.0.1:8787/guest` and check for HTTP 200 and `Cache-Control: no-store`. Handle the returned token as a credential. The local integration check confirmed that concurrent requests return independent cases, each with the exact seed, a 24-hour deadline and static evidence references. It also confirmed digest-only storage, that the ownership RPC denies cross-guest, expired and signed-in cases, and that a failed insert rolls the whole copy back.
