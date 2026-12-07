// The API Lambda's entry point, behind its Function URL.
import { handle } from "hono/aws-lambda";
import { createApp, envFromProcess } from "./app.ts";

export const handler = handle(createApp(envFromProcess()));
