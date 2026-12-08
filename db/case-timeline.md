# Case reads and timeline saving (SB-30)

`case-timeline.ts` provides independently testable services for `GET /cases/:id` and `PUT /cases/:id/timeline`. The read function returns the case, exhibits by number, timeline by event date and round history by start time. It projects the fields in `CaseRes`. Guest exhibit URLs come from SB-29's `sampleExhibitFile` after the case is authorized.

The guest write function replaces the complete timeline. The service validates the `TimelineReq` fields and masks `what` through `maskNumbers` before calling PostgreSQL. Approval stays per event, and an empty array clears the timeline. The database matches the guest digest, case ID and expiry, locks the case for concurrent replacements, and resolves exhibit numbers within that case. An invalid reference or insertion failure rolls back the entire replacement.

## Hono integration

Wire `CaseTimelineTransport` after [SB-46](https://github.com/mahyar-jbr/shadowbox/pull/17), [SB-28](https://github.com/mahyar-jbr/shadowbox/pull/55) and [SB-29](https://github.com/mahyar-jbr/shadowbox/pull/56) land. The SQL migration sorts after both dependency migrations and checks for the SB-29 guest ownership function.

- Forward signed-in user JWTs to `read_case_snapshot` with `case_id` only. PostgreSQL uses the JWT role and RLS on the case and its children.
- Use the existing server service-role transport for guest calls to `read_case_snapshot` and `replace_guest_timeline`. Send `case_id` and the SHA-256 digest as `token_digest`, and send the validated `events` on writes. The database functions run with the caller's existing table permissions. The API transport must pass through a Data API `401` status and PostgreSQL `23503` code so the service can return safe contract errors.
- Keep signed-in timeline writes at `403 forbidden` until the trusted write mechanism is agreed. The `fileUrl` for signed-in exhibits is optional pending the private S3 signer in Hono. Filter credentials, RPC bodies and internal database errors from logs.

## Verification

The unit tests run with `npm --prefix ai test -- test/case-timeline.test.ts`. To run the native suite, use PostgreSQL 17, a `pg` Node driver installed outside the repo, and a new private Unix-socket cluster. The test reads dependency migrations straight from Git and creates local fixtures for the Amplify roles and JWT claims.

```sh
sb30_scratch=$(mktemp -d /tmp/shadowbox-sb30.XXXXXX)
mkdir -m 700 "$sb30_scratch/socket"
initdb -D "$sb30_scratch/data" -U sb30_test_admin --auth-local=trust --auth-host=reject --locale=C --encoding=UTF8
pg_ctl -D "$sb30_scratch/data" -l "$sb30_scratch/postgres.log" \
  -o "-c listen_addresses='' -c unix_socket_directories=$sb30_scratch/socket -c unix_socket_permissions=0700" -w start
trap 'pg_ctl -D "$sb30_scratch/data" -m fast -w stop' EXIT
SB30_PG_SOCKET="$sb30_scratch/socket" \
  SB30_PG_DRIVER=/absolute/path/to/node_modules/pg/lib/index.js \
  SB30_SB28_REF=980a1414d1509963ecdb91cfbd774e33b690a1e1 \
  SB30_SB29_REF=63805195638b0cb28e1aecefb02501cf27ce287f \
  node --test db/test/case-timeline-postgres.test.mjs
```
