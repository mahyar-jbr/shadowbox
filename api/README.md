# API

The Shadowbox API: one Hono app that serves every route in `contract.ts`. In AWS it runs on a Lambda behind a Function URL (deployed by `infra/template.yaml`); locally it runs with plain Node, with no Docker and no AWS.

| Path | What it does |
|---|---|
| `contract.ts` | The API contract: every route's request and response types, the AI module's interface and shared limits. Changes need Mahyar's and Kasra's approval |
| `src/app.ts` | The shared Hono app. The Lambda serves `/health` and uses the contract's error shape for unknown paths |
| `src/lambda.ts` | The Lambda handler for Function URL requests |
| `src/speech-routes.ts` | `POST /speech` (SB-88): speaks one AI line of the caller's own round, found by its number, never text the client sends |
| `src/speech-cap.ts` | The voices' daily cap (D105): counts each new line's characters in `usage/speech/<YYYY-MM-DD>.json` in the stack's bucket with a conditional write, and says no past 14,000 a day in production or 2,000 on dev, or when the count can't be read or written |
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

## SB-32 authentication acceptance

The browser uses the Gen 3 client in token mode and keeps the session in `sessionStorage` (D79). Hono verifies the access token against the configured backend's `/auth/jwks` with its publishable key. Verification requires ES256, the backend origin as issuer and audience, an expiry and a nonblank subject. The request keeps the verified subject for server-side ownership decisions and forwards the original JWT to the Data API. An invalid Authorization header returns an uncached 401 even when a guest token is present.

| Protected routes | Ownership check |
|---|---|
| `GET /cases/:id`, `PUT /cases/:id/timeline` | The case snapshot and timeline RPCs check the owner. Signed-in replacement also requires D77. |
| `POST /rounds`, `POST /turn` | The hearing RPCs check case ownership and expiry. Signed-in writes require D77. The daily round quota follows PostgreSQL's `auth.uid()`. |
| `POST /score`, `POST /feedback` | The scoring RPCs check the owning, unexpired round and its private metrics association. Signed-in writes require D77. |
| `POST /speech` | The hearing-context RPC checks access before any saved AI reply is spoken. The signed-in hourly cap follows the verified subject across token renewal. |

Guest calls use the existing SigV4 transport and the database checks the digest, case and expiry. `POST /guest` and `GET /health` are public. The route inventory above covers the current Lambda.

1. Use a disposable Finch-backed Gen 3 project with all fourteen migrations and a local D77 proof initialized as described in the [migration runbook](../migrations/README.md#initialize-the-d77-proof-hash). Use two fictional accounts and an approved case for each. In a real browser, test sign-up with email verification off, sign-in, reload, JWT renewal before expiry, sign-out and closing and reopening the tab. Verify the session stays in tab storage and the API receives the access token.
2. For each protected route, test the owner, the other user's credentials, missing credentials and an invalid Bearer header alongside a valid guest token. Exercise the valid guest path and reject cross-guest access. Check forged and expired JWTs, and use a signed test fixture to check issuer, audience and missing claims independently of the signature check. Test scoring and feedback, owned speech, the account's daily hearing limit and the speech cap across token renewal.
3. Request a reset through `backend.auth.requestPasswordReset` with a trusted local redirect. Open the link captured by the disposable backend's Mailpit instance and use the one-time token with `backend.auth.resetPassword`. Verify the replacement password works, the old password and reused reset token fail, and the previous managed session cannot renew. [Amplify password reset](https://docs.aws.amazon.com/amplify/latest/userguide/backend-auth-password.html#reset-a-password) · [Local auth and Mailpit](https://docs.aws.amazon.com/amplify/latest/userguide/backend-local-auth.html#read-auth-emails)

Mahyar's frontend still needs the **Forgot password** entry point, a reset-request form and a reset-link destination that accepts the token and submits the new password through the Gen 3 client. SB-32 stays in progress until this browser flow is verified.
