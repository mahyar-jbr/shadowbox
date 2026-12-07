/** Which AI job made a call. */
export type AiJob = "reader" | "other_side" | "followup" | "scorer" | "guard" | "live_check";

/**
 * One line per model call. Counts and timings only: never the prompt, the reply,
 * the user's words or anything from their files.
 */
export type AiCallLog = {
  job: AiJob;
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  attempts: number;
  outcome: "ok" | "fallback";
  /** The error's name only (for example ThrottlingException), never its message. */
  errorName?: string;
};

export type Logger = (entry: AiCallLog) => void;

export const consoleLogger: Logger = (entry) => {
  console.log(JSON.stringify({ type: "ai_call", ...entry }));
};
