# AI module

The API's routes call this module's four functions (`openRound`, `turn`, `readEvidence`, `score`, typed in `api/contract.ts`); nothing else calls Nova. `openRound` and `turn` run the hearing logic; `readEvidence` and `score` still return canned data until their tickets land.

- `src/hearing.ts`: the hearing logic, in plain code with no model calls. It walks the question bank in the LTB's order, decides who speaks and what the user's next turn is (and its time limit), fills each line from the approved case facts, gives the landlord's side its positions, and ends the round at closing or at 20 user turns. It rebuilds its place from the saved turns' question IDs, so a retried request gets the same answer.
- `bank/t6.json`: the T6 question bank; `bank/check-bank.ts` checks its format (also run by `npm test`).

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
