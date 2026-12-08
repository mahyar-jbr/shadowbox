# Database helpers

Shared data-layer helpers used before Shadowbox stores user text.

`mask.ts` exports `maskNumbers(text)`, a pure TypeScript function that replaces sensitive-number candidates with `[hidden]`. It has no dependencies and never logs its input. The API routes will call it before saving exhibit text, events, turns and feedback; the evidence reader already uses the same function as a second layer after Nova.

The unit tests live in `ai/test/mask.test.ts` so they run in the repository's existing TypeScript and Vitest setup.
