// The API Lambda's entry point. Function URL requests go to the Hono app. A direct
// invoke with {"selfTest": ...} runs a live check on the dev stack (selftest.ts); the
// public Function URL can't send one, because its events always carry requestContext.
import { handle } from "hono/aws-lambda";
import { consoleLogger, createModelAi, createSpeech, modelConverse } from "../../ai/src/index.ts";
import { createApp, envFromProcess } from "./app.ts";
import { isSelfTest, runSelfTest } from "./selftest.ts";
import { createSpeechCap, speechDailyLimit } from "./speech-cap.ts";

/** Polly for the AI's lines, counted against the day's cap in the stack's own bucket (D105). */
const speech = () =>
  createSpeech({ reserve: createSpeechCap({ bucket: process.env.EVIDENCE_BUCKET ?? "", limit: speechDailyLimit(process.env.APP_NAME) }) });

const http = handle(createApp(envFromProcess(), undefined, createModelAi({ converse: modelConverse(), log: consoleLogger }), speech()));

/** Lambda's handler: Function URL requests, or a self-test from a direct invoke. */
export const handler = async (event: unknown, context: unknown) =>
  isSelfTest(event) ? runSelfTest(event) : http(event as never, context as never);
