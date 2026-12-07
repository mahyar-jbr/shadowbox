# AI module

The API's routes call this module's four functions (`openRound`, `turn`, `readEvidence`, `score`, typed in `api/contract.ts`); nothing else calls Nova. Today they return canned data in the contract's shapes. The hearing logic, replies, guard, reader and scorer replace them one ticket at a time.

- `src/nova.ts`: `callNovaJson`, the one way we ask Nova 2 Lite for JSON. It validates the answer against a schema, tries once more with a note if it doesn't match, and returns a safe fallback if it still doesn't. Replies use forced tool use; the reader asks for JSON in the reply text.
- `src/log.ts`: one log line per model call, with tokens, latency, attempts and outcome. Never the prompt, the reply or the user's words.
- `src/config.ts`: the model, `us.amazon.nova-2-lite-v1:0` in us-east-1, so prompts stay in US Regions.

```bash
cd ai
npm install
npm test            # unit tests, with a fake Bedrock client
npm run typecheck
node scripts/live-check.ts <image>   # one real call; needs AWS credentials
```
