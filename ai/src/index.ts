// The AI module. The API routes call these four functions; nothing else calls Nova.
// The hearing logic (openRound, turn) is plain code over the question bank. The
// scorer uses rules only here; the reader is still canned until its ticket lands.
import type { AiModule } from "../../api/contract.ts";
import { cannedReadEvidence } from "./canned.ts";
import { scoreRound } from "./score.ts";
import * as hearing from "./hearing.ts";

/** The module with code only, no model: for local runs and tests. */
export function createAi(): AiModule {
  return {
    openRound: async (facts, opts) => hearing.openRound(facts, opts),
    turn: async (facts, round, userText) => hearing.turn(facts, round, userText),
    readEvidence: cannedReadEvidence,
    score: (input) => scoreRound(input),
  };
}

export { createNovaAi, type NovaDeps } from "./replies.ts";
export { ReaderError } from "./reader.ts";
export { maskNumbers } from "./mask.ts";
export { NOVA_MODEL_ID, NOVA_REGION } from "./config.ts";
export { bedrockConverse, callNovaJson, type ConverseFn, type JsonCallOptions, type JsonCallResult } from "./nova.ts";
export { consoleLogger, type AiCallLog, type AiJob, type Logger } from "./log.ts";
