// Tests for the API app: /health against a reachable, failing or missing backend, and unknown paths.
import { describe, expect, it } from "vitest";
import { createApp, envFromProcess } from "../src/app.ts";

const reply = (status: number) => (async () => new Response("{}", { status })) as unknown as typeof fetch;

describe("GET /health", () => {
  it("is ok when the backend answers", async () => {
    let seen: { url: string; key?: string } | undefined;
    const fakeFetch = (async (url: string, init?: RequestInit) => {
      seen = { url, key: (init?.headers as Record<string, string>)?.apikey };
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    const app = createApp({ backendUrl: "https://backend.example/", publishableKey: "pk", version: "abc123", fetch: fakeFetch });
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, version: "abc123", db: "ok" });
    expect(seen).toEqual({ url: "https://backend.example/rest/", key: "pk" });
  });

  it("counts a 4xx from the backend as reachable", async () => {
    const app = createApp({ backendUrl: "https://b.example", version: "v", fetch: reply(401) });
    expect((await (await app.request("/health")).json()).db).toBe("ok");
  });

  it("answers 503 when the backend is down, unreachable or not set", async () => {
    const thrower = (async () => {
      throw new Error("ECONNREFUSED");
    }) as unknown as typeof fetch;
    for (const env of [
      { backendUrl: "https://b.example", version: "v", fetch: reply(503) },
      { backendUrl: "https://b.example", version: "v", fetch: thrower },
      { version: "v" },
    ]) {
      const res = await createApp(env).request("/health");
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ ok: false, version: "v", db: "down" });
    }
  });

  it("never returns the write proof", async () => {
    const proof = "a".repeat(64);
    const app = createApp({ backendUrl: "https://b.example", version: "v", writeProof: proof, fetch: reply(200) });
    for (const path of ["/health", "/nope"]) {
      expect(await (await app.request(path)).text()).not.toContain(proof);
    }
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
