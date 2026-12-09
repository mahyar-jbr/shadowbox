import type { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { bodyLimit } from "hono/body-limit";
import { readCase, replaceTimeline, type CaseAccess, type CaseTimelineTransport } from "../../db/case-timeline.ts";
import { sampleExhibitFile } from "../../db/guest.ts";
import type { AppEnv } from "./app.ts";
import { createUserRpc } from "./data-api.ts";
import { createServiceRpc } from "./guest-data-api.ts";
import { createUserVerifier } from "./user-auth.ts";

const maxTimelineBytes = 256 * 1024;
const tooLarge = { error: { code: "too_large", message: "The timeline is too large." } } as const;
const noStore = createMiddleware(async (c, next) => {
  c.header("Cache-Control", "no-store");
  await next();
});

/** Register private case routes using the least-privileged transport for each identity. */
export function registerCaseRoutes(app: Hono, env: AppEnv) {
  const verify = createUserVerifier(env);
  const guestRpc = createServiceRpc(env);
  const userRpc = createUserRpc(env);
  const transport: CaseTimelineTransport = {
    readAsUser: (jwt, args) => userRpc("read_case_snapshot", jwt, args),
    readAsGuest: (args) => guestRpc("read_case_snapshot", args),
    replaceAsGuest: (args) => guestRpc("replace_case_timeline", args),
    replaceAsUser: (jwt, args) => {
      if (!env.writeProof) throw Object.assign(new Error("The write proof is unavailable."), { status: 403 });
      return userRpc("replace_case_timeline", jwt, { ...args, p_proof: env.writeProof });
    },
    sampleExhibitFile,
  };

  async function access(headers: Headers): Promise<CaseAccess> {
    const authorization = headers.get("Authorization");
    if (authorization !== null) {
      const user = await verify(authorization);
      return user ? { kind: "signed-in", jwt: user.jwt } : null;
    }
    const token = headers.get("X-Guest-Token");
    return token ? { kind: "guest", token } : null;
  }

  app.get("/cases/:id", noStore, async (c) => {
    const result = await readCase(transport, await access(c.req.raw.headers), c.req.param("id"));
    return c.json(result.body, result.status);
  });
  app.put("/cases/:id/timeline", noStore, bodyLimit({
    maxSize: maxTimelineBytes,
    onError: (c) => c.json(tooLarge, 413),
  }), async (c) => {
    const identity = await access(c.req.raw.headers);
    let body: unknown;
    try {
      const bytes = await c.req.arrayBuffer();
      if (bytes.byteLength > maxTimelineBytes) return c.json(tooLarge, 413);
      body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      body = undefined;
    }
    const result = await replaceTimeline(transport, identity, c.req.param("id"), body);
    return c.json(result.body, result.status);
  });
}
