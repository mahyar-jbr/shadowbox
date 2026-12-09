// Tests the Hono guest route and the signed RPC boundary without AWS calls.
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import seed from "../../sample/seed.json" with { type: "json" };
import { createApp } from "../src/app.ts";

const sampleCaseId = "6e9d9493-7d49-4948-8cf2-f10b99210645";
const expiresAt = "2026-12-10T00:00:00.000Z";
const env = { backendUrl: "https://backend.example/", awsRegion: "us-east-1", publishableKey: "fixture-publishable", version: "test" };

beforeEach(() => {
  vi.stubEnv("AWS_PROFILE", undefined);
  vi.stubEnv("AWS_ACCESS_KEY_ID", "fixture-access-key");
  vi.stubEnv("AWS_SECRET_ACCESS_KEY", "fixture-secret");
  vi.stubEnv("AWS_SESSION_TOKEN", "fixture-session");
});

afterEach(() => vi.unstubAllEnvs());

describe("POST /guest", () => {
  it("signs only the seed and digest with server credentials and keeps the token response uncached", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ sampleCaseId, expiresAt }));
    const res = await createApp({ ...env, fetch: send }).request("/guest", {
      method: "POST",
      headers: { Authorization: "Bearer client-session", "X-Guest-Token": "client-guest" },
      body: JSON.stringify({ sample: "client seed", token_digest: "client digest" }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const guest = await res.json();
    expect(guest).toEqual({ guestToken: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/), sampleCaseId, expiresAt });

    expect(send).toHaveBeenCalledTimes(1);
    const [url, init] = send.mock.calls[0];
    expect(String(url)).toBe("https://backend.example/rest/rpc/create_sample_guest");
    expect(init).toMatchObject({ method: "POST", redirect: "error" });
    const headers = new Headers(init?.headers);
    expect(headers.get("Authorization")).toMatch(/^AWS4-HMAC-SHA256 Credential=fixture-access-key\/\d{8}\/us-east-1\/amplifygen3\/aws4_request,/);
    expect(headers.get("X-Amz-Security-Token")).toBe("fixture-session");
    expect(headers.get("apikey")).toBeNull();
    expect(headers.get("X-Guest-Token")).toBeNull();
    expect(JSON.parse(String(init?.body))).toEqual({
      token_digest: `\\x${createHash("sha256").update(guest.guestToken).digest("hex")}`, sample: seed,
    });
    expect(String(init?.body)).not.toContain(guest.guestToken);
  });

  it.each([
    [403, { message: "fixture backend details" }],
    [200, { unexpected: "fixture backend details" }],
  ])("returns an uncached safe error on a rejected or malformed RPC (%s)", async (status, body) => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(Response.json(body, { status }));
    const res = await createApp({ ...env, fetch: send }).request("/guest", { method: "POST" });
    expect(res.status).toBe(500);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({
      error: { code: "server_error", message: "Something went wrong on our side. Try again in a minute." },
    });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it.each([
    { backendUrl: undefined },
    { awsRegion: undefined },
    { backendUrl: "http://backend.example" },
    { backendUrl: "https://user:pass@backend.example" },
  ])("fails without sending credentials when backend configuration is missing or unsafe (%j)", async (settings) => {
    const send = vi.fn<typeof fetch>();
    const res = await createApp({ ...env, ...settings, fetch: send }).request("/guest", { method: "POST" });
    expect(res.status).toBe(500);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(send).not.toHaveBeenCalled();
  });
});
