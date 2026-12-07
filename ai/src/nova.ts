// The one way the AI module asks Nova 2 Lite for JSON: build the Converse request,
// validate the answer, retry once, fall back safely, and log counts only.
import {
  BedrockRuntimeClient,
  ConverseCommand,
  type ContentBlock,
  type ConverseCommandInput,
  type ConverseCommandOutput,
  type Message,
} from "@aws-sdk/client-bedrock-runtime";
import { z } from "zod";
import { NOVA_MODEL_ID, NOVA_REGION } from "./config.ts";
import { consoleLogger, type AiJob, type Logger } from "./log.ts";

/** One Converse call. Tests pass a fake; the API passes `bedrockConverse()`. */
export type ConverseFn = (input: ConverseCommandInput) => Promise<ConverseCommandOutput>;

/** The real Converse call, through the Bedrock client in the US profile's Region. */
export function bedrockConverse(client = new BedrockRuntimeClient({ region: NOVA_REGION })): ConverseFn {
  return (input) => client.send(new ConverseCommand(input));
}

export type JsonCallOptions<T> = {
  job: AiJob;
  system: string;
  messages: Message[];
  schema: z.ZodType<T>;
  /**
   * "tool": Nova must call one tool whose input is the schema (constrained decoding).
   * "text": Nova writes the JSON in its reply. The Nova guide recommends this for reading files.
   */
  mode: "tool" | "text";
  temperature: number;
  maxTokens: number;
  /** Used when Nova fails twice, so the caller always gets a valid value. */
  fallback: T;
  converse: ConverseFn;
  toolName?: string;
  toolDescription?: string;
  log?: Logger;
  now?: () => number;
};

export type JsonCallResult<T> = { value: T; ok: boolean; attempts: number };

const RETRY_NOTE = "Your last reply did not match the required format. Reply again, using only the required format.";

/** A JSON schema Bedrock accepts: the zod schema without its "$schema" key. */
function toToolSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _ignored, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>;
  return rest;
}

/** The Converse request for one attempt: the model, the prompt, and a forced tool in tool mode. */
export function buildConverseInput<T>(o: JsonCallOptions<T>, retry: boolean): ConverseCommandInput {
  const toolName = o.toolName ?? "answer";
  const messages = retry ? withRetryNote(o.messages) : o.messages;
  return {
    modelId: NOVA_MODEL_ID,
    system: [{ text: o.system }],
    messages,
    inferenceConfig: { temperature: o.temperature, maxTokens: o.maxTokens },
    ...(o.mode === "tool"
      ? {
          toolConfig: {
            tools: [
              {
                toolSpec: {
                  name: toolName,
                  description: o.toolDescription ?? "Give your answer in this exact shape.",
                  inputSchema: { json: toToolSchema(o.schema) as never },
                },
              },
            ],
            toolChoice: { tool: { name: toolName } },
          },
        }
      : {}),
  };
}

/** Converse needs roles to alternate, so the retry note joins the last user message. */
function withRetryNote(messages: Message[]): Message[] {
  const copy = messages.map((m) => ({ ...m, content: [...(m.content ?? [])] }));
  const last = copy.at(-1);
  if (last?.role === "user") last.content.push({ text: RETRY_NOTE });
  else copy.push({ role: "user", content: [{ text: RETRY_NOTE }] });
  return copy;
}

/** The tool input, or the JSON object in the reply text. Undefined when there is none. */
export function extractJson(res: ConverseCommandOutput, mode: "tool" | "text"): unknown {
  const content: ContentBlock[] = res.output?.message?.content ?? [];
  if (mode === "tool") return content.find((b) => b.toolUse)?.toolUse?.input;
  const text = content.map((b) => b.text ?? "").join("");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return undefined;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return undefined;
  }
}

/**
 * Asks Nova for JSON that matches `schema`. Validates the answer, tries once more
 * if it doesn't match, and returns `fallback` if it still doesn't. Logs one line
 * with tokens and latency, never text.
 */
export async function callNovaJson<T>(o: JsonCallOptions<T>): Promise<JsonCallResult<T>> {
  const now = o.now ?? Date.now;
  const log = o.log ?? consoleLogger;
  const started = now();
  let inputTokens = 0;
  let outputTokens = 0;
  let errorName: string | undefined;

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await o.converse(buildConverseInput(o, attempt > 1));
      inputTokens += res.usage?.inputTokens ?? 0;
      outputTokens += res.usage?.outputTokens ?? 0;
      const parsed = o.schema.safeParse(extractJson(res, o.mode));
      if (parsed.success) {
        log({ job: o.job, model: NOVA_MODEL_ID, inputTokens, outputTokens, latencyMs: now() - started, attempts: attempt, outcome: "ok" });
        return { value: parsed.data, ok: true, attempts: attempt };
      }
    } catch (err) {
      errorName = err instanceof Error ? err.name : "UnknownError";
    }
  }

  log({
    job: o.job,
    model: NOVA_MODEL_ID,
    inputTokens,
    outputTokens,
    latencyMs: now() - started,
    attempts: 2,
    outcome: "fallback",
    ...(errorName ? { errorName } : {}),
  });
  return { value: o.fallback, ok: false, attempts: 2 };
}
