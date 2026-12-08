// The Shadowbox API: one Hono app, served by the Lambda's Function URL (and by plain
// Node locally). The routes in contract.ts land here; this first version answers
// /health so the stack can be deployed and checked.
// CORS is set on the Function URL itself, so the app doesn't add its own headers.
import { Hono } from "hono";
import type { HealthRes } from "../contract.ts";

/** What the app needs from its environment; tests pass their own. */
export type AppEnv = {
  /** The Gen 3 backend's URL (AMPLIFY_BACKEND_URL). */
  backendUrl?: string;
  /** The backend's publishable key. Public by design: the browser has it too. */
  publishableKey?: string;
  /**
   * The server-only write proof (D77). Every write goes through a database function that
   * takes it as `p_proof`; never log it or put it in a response.
   */
  writeProof?: string;
  version: string;
  fetch?: typeof fetch;
};

/**
 * Reachable means the backend answered at all, within 10 seconds: a backend asleep after
 * 5 idle minutes takes a few seconds to wake. A real query comes with the tables.
 */
async function checkBackend(env: AppEnv): Promise<HealthRes["db"]> {
  if (!env.backendUrl) return "down";
  try {
    const res = await (env.fetch ?? fetch)(`${env.backendUrl.replace(/\/$/, "")}/rest/`, {
      headers: env.publishableKey ? { apikey: env.publishableKey } : {},
      signal: AbortSignal.timeout(10_000),
    });
    return res.status < 500 ? "ok" : "down";
  } catch {
    return "down";
  }
}

/** The Hono app with every route. */
export function createApp(env: AppEnv) {
  const app = new Hono();

  app.get("/health", async (c) => {
    const db = await checkBackend(env);
    const body: HealthRes = { ok: db === "ok", version: env.version, db };
    return c.json(body, db === "ok" ? 200 : 503);
  });

  app.notFound((c) => c.json({ error: { code: "not_found", message: "That page doesn't exist." } }, 404));
  app.onError((_err, c) =>
    c.json({ error: { code: "server_error", message: "Something went wrong on our side. Please try again." } }, 500),
  );
  return app;
}

/** The app's settings from the Lambda's (or the shell's) environment variables. */
export function envFromProcess(): AppEnv {
  return {
    backendUrl: process.env.AMPLIFY_BACKEND_URL,
    publishableKey: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY,
    writeProof: process.env.WRITE_PROOF,
    version: process.env.APP_VERSION ?? "dev",
  };
}
