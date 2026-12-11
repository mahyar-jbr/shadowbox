// The API Lambda's entry point. Function URL requests go to the Hono app. A direct
// invoke with {"selfTest": ...} runs a live check on the dev stack (selftest.ts); the
// public Function URL can't send one, because its events always carry requestContext.
import { handle } from "hono/aws-lambda";
import { consoleLogger, createModelAi, createSpeech, modelConverse } from "../../ai/src/index.ts";
import { createApp, envFromProcess } from "./app.ts";
import { isSelfTest, runSelfTest } from "./selftest.ts";

const http = handle(createApp(envFromProcess(), undefined, createModelAi({ converse: modelConverse(), log: consoleLogger }), createSpeech()));

/** Lambda's handler: Function URL requests, or a self-test from a direct invoke. */
export const handler = async (event: unknown, context: unknown) =>
  isSelfTest(event) ? runSelfTest(event) : http(event as never, context as never);
