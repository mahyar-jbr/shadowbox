// The AI module. The API routes call these four functions; nothing else calls Nova.
// For now every function returns canned data in the contract's shapes. The hearing
// logic, replies, guard, reader and scorer replace them ticket by ticket.
import type { AiModule } from "../../api/contract.ts";
import { cannedAi } from "./canned.ts";

export function createAi(): AiModule {
  return cannedAi;
}

export { NOVA_MODEL_ID, NOVA_REGION } from "./config.ts";
export { bedrockConverse, callNovaJson, type ConverseFn, type JsonCallOptions, type JsonCallResult } from "./nova.ts";
export { consoleLogger, type AiCallLog, type AiJob, type Logger } from "./log.ts";
