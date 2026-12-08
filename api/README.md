# API

The Shadowbox API: one Hono app that serves every route in `contract.ts`. In AWS it runs on a Lambda behind a Function URL (deployed by `infra/template.yaml`); locally it runs with plain Node, with no Docker and no AWS.

| Path | What it does |
|---|---|
| `contract.ts` | The API contract: every route's request and response types, the AI module's interface and shared limits. Changes need Mahyar's and Kasra's approval |
| `src/app.ts` | The shared Hono app. The Lambda serves `/health` and uses the contract's error shape for unknown paths |
| `src/lambda.ts` | The Lambda handler for Function URL requests |
| `src/nightly.ts` | The nightly check: calls `/health` and emails an alert through SNS if it fails |
| `src/dev.ts` | The local server, on http://127.0.0.1:8787, with optional [scripted routes](stubs/README.md) |
| `scripts/bundle.ts` | Bundles both handlers, with the AI module and the contract, into `dist/` for `sam deploy` |
| `test/` | Unit tests and local HTTP integration tests |

```bash
cd api
npm ci
npm run dev            # http://127.0.0.1:8787; set AMPLIFY_BACKEND_URL=http://localhost:3001 to use the local backend
SHADOWBOX_API_MODE=local-scripted npm run dev
npm test
npm run typecheck
npm run bundle         # dist/lambda.mjs and dist/nightly.mjs
```

Live verification of a Lambda build requires a separate deployment. The production bundle serves the real health path and excludes the scripted backend.
