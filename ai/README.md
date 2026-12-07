# AI module

The API's routes call this module's four functions (`openRound`, `turn`, `readEvidence`, `score`, typed in `api/contract.ts`); nothing else calls Nova. `openRound` and `turn` run the hearing logic; `readEvidence` and `score` still return canned data until their tickets land.

- `src/hearing.ts`: the hearing logic, in plain code with no model calls. It walks the question bank in the LTB's order, decides who speaks and what the user's next turn is (and its time limit), fills each line from the approved case facts, gives the landlord's side its positions, and ends the round at closing or at 20 user turns. It rebuilds its place from the saved turns' question IDs, so a retried request gets the same answer.
- `src/replies.ts`: Nova's part of a turn, kept small. Nova decides whether an answer responded to the question (if not, code asks a bank followup, once), which bank positions fit the landlord's side, and what the landlord says when the tenant asks them a question: the only free text Nova writes, cut to 40 words and guard-checked. Each decision falls back to code if Nova fails. `createNovaAi({ converse: bedrockConverse() })` is the module the API uses in AWS; `createAi()` stays code-only for local work and tests.
- `src/score.ts`: the Clarity score, four checks of 25 points about delivery only. Rules count real dates against vague ones ("a while ago") and unanswered "when" questions, exhibit numbers against evidence named without one, and each answer's time against its limit (mic time, or words at 150 a minute; 3 minutes for the opening, 1 for answers). Nova judges only whether each question's first sentence answered it, with a rule fallback. Up to 3 highlights quote the user, with notes from fixed delivery templates; a quote that talks of winning or strength never reaches the card.
- `src/reader.ts`: the evidence reader. One file in (photo or PDF, sent to Nova under a neutral name such as `exhibit-3`, never the user's file name); a short title, the document's date, a summary under 40 words, at most 1,500 characters of masked text and dated events out. A HEIC photo, a file over 10 MB or an unreadable file gets a plain message (`ReaderError`), not a crash. `src/mask.ts` hides SIN-, card- and account-like numbers in everything it returns. `npm run reader:live` reads the six sample files with real Nova and checks them against the seed.
- `src/guard.ts`: guard v1, rules only. Before the hearing logic sees the user's words, distress gets the crisis card and the round pauses; a request for advice or a prediction gets a refusal in role, the referral card (product copy, word for word) and the same question again. Every line is scanned before it's sent (outcomes, case strength, advice words, percentages, case citations, statute sections) and swapped for a safe line in the same role if it trips. The Nova checks join before any tester session.
- `guard-set/`: the guard test set, 58 prompts (12 of them allowed questions) played 3 times each as the user's turn in a round. `npm run guard` runs it with the rules alone (also part of `npm test`); `npm run guard:live` runs it through Nova 2 Lite and needs AWS credentials. Any failure exits 1.
- The Nova guard (in `src/replies.ts`): a message the rules let through but that has a question mark or a cue word gets a Nova screen (advice, outcome, distress, injection, off topic, or none); the landlord's free-text answer gets a Nova check, one regeneration, then a bank answer.
- `bank/t6.json`: the T6 question bank; `bank/check-bank.ts` checks its format (also run by `npm test`).

- `src/nova.ts`: `callNovaJson`, the one way we ask Nova 2 Lite for JSON. It validates the answer against a schema, tries once more with a note if it doesn't match, and returns a safe fallback if it still doesn't. Replies use forced tool use; the reader asks for JSON in the reply text.
- `src/log.ts`: one log line per model call, with tokens, latency, attempts and outcome. Never the prompt, the reply or the user's words.
- `src/config.ts`: the model, `us.amazon.nova-2-lite-v1:0` in us-east-1, so prompts stay in US Regions.

```bash
cd ai
npm install
npm test            # unit tests, with a fake Bedrock client
npm run guard       # the guard test set, rules only
npm run typecheck
node scripts/live-check.ts <image>   # one real call; needs AWS credentials
```
