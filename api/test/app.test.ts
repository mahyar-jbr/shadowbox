// Tests for the API app's database health probe and error responses.
import { describe, expect, it } from "vitest";
import { createApp, envFromProcess } from "../src/app.ts";

const reply = (status: number, body: string | null) => (async () => new Response(body, { status })) as typeof fetch;

describe("GET /health", () => {
  it("runs the read-only database probe using the publishable key", async () => {
    let seen: { url: string; headers: Headers; signal?: AbortSignal | null } | undefined;
    const fakeFetch = (async (url: string, init?: RequestInit) => {
      seen = { url, headers: new Headers(init?.headers), signal: init?.signal };
      return new Response("true", { status: 200 });
    }) as unknown as typeof fetch;
    const app = createApp({ backendUrl: "https://backend.example/", publishableKey: "pk", version: "abc123", fetch: fakeFetch });
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, version: "abc123", db: "ok" });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(seen?.url).toBe("https://backend.example/rest/rpc/database_health");
    expect(seen?.headers.get("apikey")).toBe("pk");
    expect(seen?.headers.has("authorization")).toBe(false);
    expect(seen?.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([
    [401, '{"message":"bad key"}'], [403, '{"message":"permission denied"}'],
    [404, '{"code":"PGRST202"}'], [500, '{"code":"42P01"}'], [503, null],
    [204, null], [200, "false"], [200, '"true"'], [200, '{"ok":true}'], [200, "invalid JSON"],
  ])("returns safe 503 for an unsuccessful database probe (%s, %s)", async (status, body) => {
    const app = createApp({ backendUrl: "https://b.example", publishableKey: "pk", version: "v", fetch: reply(status, body) });
    const res = await app.request("/health");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, version: "v", db: "down" });
  });

  it("answers 503 when the backend is unreachable or configuration is incomplete", async () => {
    const reject = (async () => { throw new Error("ECONNREFUSED"); }) as typeof fetch;
    for (const env of [
      { backendUrl: "https://b.example", publishableKey: "pk", version: "v", fetch: reject },
      { backendUrl: "https://b.example", version: "v", fetch: reply(200, "true") },
      { publishableKey: "pk", version: "v", fetch: reply(200, "true") },
    ]) {
      const res = await createApp(env).request("/health");
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ ok: false, version: "v", db: "down" });
    }
  });

  it("never returns the write proof", async () => {
    const proof = "a".repeat(64);
    const env = { backendUrl: "https://b.example", publishableKey: "pk", version: "v", writeProof: proof };
    const app = createApp({ ...env, fetch: reply(200, "true") });
    const health = await app.request("/health");
    expect(health.status).toBe(200);
    expect(await health.text()).not.toContain(proof);
    expect(await (await app.request("/nope")).text()).not.toContain(proof);
    const failedProbe = createApp({ ...env, fetch: reply(403, JSON.stringify({ message: proof })) });
    expect(await (await failedProbe.request("/health")).text()).not.toContain(proof);
  });

  it("answers an unexpected error with the web app's message, word for word", async () => {
    const app = createApp({ version: "v" });
    app.get("/explode", () => {
      throw new Error("boom");
    });
    const res = await app.request("/explode");
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: { code: "server_error", message: "Something went wrong on our side. Try again in a minute." },
    });
  });

  it("answers unknown paths with the contract's error shape", async () => {
    const res = await createApp({ version: "v" }).request("/nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: "not_found", message: "That page doesn't exist." } });
  });
});

describe("envFromProcess", () => {
  it("names the bundle's commit before the stack's APP_VERSION", () => {
    const saved = { BUILD_VERSION: process.env.BUILD_VERSION, APP_VERSION: process.env.APP_VERSION };
    try {
      process.env.APP_VERSION = "stack01";
      delete process.env.BUILD_VERSION;
      expect(envFromProcess().version).toBe("stack01");
      process.env.BUILD_VERSION = "bundle1";
      expect(envFromProcess().version).toBe("bundle1");
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });
});
