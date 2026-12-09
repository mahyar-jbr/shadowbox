# Case reads and timeline saving (SB-30)

`case-timeline.ts` backs the Hono routes `GET /cases/:id` and `PUT /cases/:id/timeline`. Reads return the case, exhibits by number, timeline by event date and rounds by start time. The snapshot exposes the fields in `CaseRes`. Guest exhibit URLs resolve through SB-29's static seed. Signed-in exhibit file URLs await the private storage signer.

Timeline replacement validates the `TimelineReq` dates, sources, approvals and exhibit numbers and masks `what` through `maskNumbers` before sending it to PostgreSQL. Requests allow up to 256 KiB of JSON, 200 events, and 2,000 UTF-16 code units per event's text. Approval stays per event. An empty array clears the timeline. The database locks the authorized case to serialize replacements and resolves exhibit numbers only within that case. An invalid reference or insertion failure rolls back the whole replacement. Both routes send `Cache-Control: no-store`.

## Authentication and the Data API

- The D79 verifier uses `jose`, ES256 and `/auth/jwks` on the configured `AMPLIFY_BACKEND_URL`. It requires a valid signature, unexpired token, matching issuer and audience, and a nonblank subject. In actual Gen 3 access tokens, both claims matched the backend origin on local Finch (`http://localhost:3001`) and dev (`https://source-upload-a7c54f--shadowbox-dev.backend.amplify.app`). Use the exact backend origin. An invalid Bearer header returns an uncached 401 even if a guest header is also supplied.
- Signed-in RPCs forward that same JWT and the publishable key. `read_case_snapshot` reads through RLS. `replace_case_timeline` calls `private.authorize_write(p_proof)` with `WRITE_PROOF` from Hono, then uses the authenticated role and RLS to replace the owner's unexpired timeline. Missing or incorrect proof fails authorization.
- Guest RPCs use the existing SigV4 transport. PostgreSQL checks the token digest, target case and expiry inside each operation. No new table grants are required. Tokens, proof, RPC bodies and database diagnostics stay out of logs and error responses.

## Dependency and rollout

PR #57 is temporarily stacked on the verified [SB-29 branch](https://github.com/mahyar-jbr/shadowbox/pull/56) so its checks use all 11 migrations in order. After SB-29 is deployed and the release is cleared, rebase this ticket onto main and retarget PR #57. Apply the SB-30 RPC migration before promoting its Lambda revision. PR CI covers the combined code, unit tests and build. Native PostgreSQL and Finch tests run separately against a disposable local database.

## Verification

Run `npm --prefix api test` for Hono routing and JWT cases and `npm --prefix ai test -- test/case-timeline.test.ts` for service validation. The native suite uses PostgreSQL 17, a `pg` Node driver installed outside the repo and a new private Unix-socket cluster. It applies the checked-out migrations and creates local fixtures for the Amplify roles and JWT claims.

```sh
sb30_scratch=$(mktemp -d /tmp/shadowbox-sb30.XXXXXX)
mkdir -m 700 "$sb30_scratch/socket"
initdb -D "$sb30_scratch/data" -U sb30_test_admin --auth-local=trust --auth-host=reject --locale=C --encoding=UTF8
pg_ctl -D "$sb30_scratch/data" -l "$sb30_scratch/postgres.log" \
  -o "-c listen_addresses='' -c unix_socket_directories=$sb30_scratch/socket -c unix_socket_permissions=0700" -w start
trap 'pg_ctl -D "$sb30_scratch/data" -m fast -w stop' EXIT
SB30_PG_SOCKET="$sb30_scratch/socket" \
  SB30_PG_DRIVER=/absolute/path/to/node_modules/pg/lib/index.js \
  node --test db/test/case-timeline-postgres.test.mjs
```

For the full HTTP path, start a fresh local Gen 3 project with Finch and all checked-out migrations. Seed a disposable D77 proof hash with the migration runbook pattern and give the local Hono app the matching `WRITE_PROOF`. Use two fictional Gen 3 users and SB-29 guest sessions to check the owner, cross-user and cross-guest paths. Exercise a genuine JWT past expiry with a test clock, and verify a failed second insert leaves the old timeline intact.
