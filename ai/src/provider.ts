// Picks the service behind every model call (D90): Claude through the Anthropic API, or
// Nova on Amazon Bedrock. Both take the same Converse request; see model.ts.
import { anthropicConverse } from "./anthropic.ts";
import { bedrockConverse } from "./bedrock.ts";
import { AI_PROVIDER, type AiProvider } from "./config.ts";
import type { ConverseFn } from "./model.ts";

/** The configured provider's ConverseFn. The API, the guard set's live run and the live checks use this. */
export function modelConverse(provider: AiProvider = AI_PROVIDER): ConverseFn {
  return provider === "anthropic" ? anthropicConverse() : bedrockConverse();
}
