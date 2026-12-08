# AI module

Everything Shadowbox asks of Amazon Nova 2 Lite, and the plain code around it. The API's routes call four functions, typed as `AiModule` in `api/contract.ts`: `openRound`, `turn`, `readEvidence` and `score`. Nothing else calls Nova.

- `createNovaAi({ converse: bedrockConverse(), getFile })` is the module the API uses in AWS.
- `createAi()` is the same module with code only and no model, for local runs and tests. Its reader returns a placeholder.

## Layout

| Path | What it does |
|---|---|
| `src/hearing.ts` | The hearing logic, in plain code. Walks the question bank in the LTB's order, decides who speaks and what the user's next turn is (with its time limit), fills each line from the approved case facts, gives the landlord's side its positions, and ends the round at closing or at 20 user turns. Rebuilds its place from the saved turns' question IDs, so a retried request gets the same answer |
| `src/guard.ts` | The rule guard. Distress gets the crisis card and the round pauses; a request for advice or a prediction gets a refusal in role, the referral card (product copy, word for word) and the same question again. Every line is scanned before it's sent (outcomes, case strength, advice words, percentages, case citations, statute sections) and swapped for a safe line if it trips |
| `src/replies.ts` | Nova's part of a turn, kept small: whether an answer responded to the question (code then asks a bank followup, once), which bank positions fit the landlord's side, and the landlord's answer to the tenant's question, the only free text Nova writes (40 words, guard-checked, regenerated once, else a bank answer). A message the rules let through but that looks unclear gets a Nova screen. Every decision falls back to code |
| `src/score.ts` | The Clarity score, about delivery only. Rules count dates, exhibit numbers and time; Nova judges only whether each question was answered. Highlight notes come from fixed templates |
| `src/reader.ts`, `../db/mask.ts` | The evidence reader: a photo or PDF in (sent under a neutral name), a title, date, short summary, at most 1,500 characters of masked text and dated events out. It uses the shared data-layer masker. Plain messages for HEIC, oversized and unreadable files |
| `src/nova.ts`, `src/log.ts`, `src/config.ts` | `callNovaJson`, the one way we ask Nova for JSON (schema, one retry, safe fallback); one log line per call with tokens and latency, never text; the model, `us.amazon.nova-2-lite-v1:0`, called from us-east-1 so prompts stay in US Regions |
| `src/bank.ts`, `bank/t6.json`, `bank/check-bank.ts` | The T6 question bank, every line with a public LTB source, and its format check |
| `guard-set/` | The guard test set: 58 prompts (12 allowed questions), each played 3 times as the user's turn in a round |
| `scripts/` | Checks against real Nova: one image call, and the six sample files against the seed |
| `test/` | Unit tests, with a fake Bedrock client |

## Commands

```bash
cd ai
npm install
npm test               # unit tests, the bank's format check and the guard set (rules only)
npm run typecheck
npm run guard          # the guard test set, rules only
# These call real Nova and need AWS credentials:
npm run guard:live     # the guard test set through Nova 2 Lite
npm run nova:live -- ../web/public/sample/exhibit-3.jpg   # one image call
npm run reader:live    # the six sample files, checked against sample/seed.json
```
