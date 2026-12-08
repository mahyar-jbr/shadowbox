# Scripted API stubs

`createScriptedApi({ mode: "local-scripted" })` returns an isolated, in-memory Fetch request handler for local development and tests. It covers the 16 routes in the current `api/contract.ts` and makes no calls to AWS, Nova or a database. Create one instance per test or local API process. Each guest gets a private copy of the sample seed and a 24-hour token.

Startup requires explicit local mode and rejects both `NODE_ENV=production` and the AWS Lambda runtime, even with fixture credentials configured. When the Hono scaffold is available, load this module through the local entry point only and keep the local listener on loopback.

Guest routes accept `X-Guest-Token`. Signed-in-only routes use an explicit `fixtureUser(headers)` callback that returns a fixture identity or `undefined`. The default disables these routes. The purge route is disabled without a configured fixture credential. Use invented identities and inputs for all stub requests. The handler masks free text before retaining it and discards the upload body and original filename. The upload URL accepts a temporary, one-use fixture ticket. Evidence reads and pack downloads return canned results.

The hearing accepts the browser mock's advice and distress phrases and the `test 429` and `test error` commands. The second normal answer produces two replies and the fifth accepted answer closes the round. Advice and distress take precedence over the normal replies while still closing on the fifth answer. Failed requests leave the turn count and retry key available. The browser mock's `test offline` command remains a client-side network simulation.

Run the request and response tests from the existing test package:

```sh
cd ai
npm test -- test/scripted-stubs.test.ts
npm run typecheck
```

SB-46's Hono/Lambda entry point and the recorded SB-5 contract sign-off are integration dependencies. Once available, connect the Fetch handler behind an explicit local scripted mode and exercise the real Hono HTTP endpoints. The infrastructure and production entry points live in SB-46.
