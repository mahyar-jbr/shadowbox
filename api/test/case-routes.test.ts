import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.ts";

const backendUrl = "https://backend.example";
const caseId = "d838f4e5-ef6b-47e2-8a41-49df0d6295dc";
const path = `/cases/${caseId}`;
const signingKey = await generateKeyPair("ES256");
const wrongKey = await generateKeyPair("ES256");
const jwk = { ...await exportJWK(signingKey.publicKey), alg: "ES256", kid: "fixture" };

async function sign(options: { issuer?: string; audience?: string; subject?: string; expires?: number; forged?: boolean } = {}) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: jwk.kid })
    .setIssuer(options.issuer ?? backendUrl)
    .setAudience(options.audience ?? backendUrl)
    .setSubject(options.subject ?? "fictional-user")
    .setExpirationTime(options.expires ?? now + 60)
    .sign(options.forged ? wrongKey.privateKey : signingKey.privateKey);
}

function appFixture(env: { writeProof?: string; backendUrl?: string; publishableKey?: string } = {}) {
  const send = vi.fn<typeof fetch>().mockImplementation(async (target) => {
    if (String(target).endsWith("/auth/jwks")) return Response.json({ keys: [jwk] });
    if (String(target).endsWith("/rest/rpc/read_case_snapshot")) return Response.json(null);
    return Response.json({ timeline: [] });
  });
  const app = createApp({ backendUrl, publishableKey: "public-fixture", version: "test", fetch: send, ...env });
  return { app, send };
}

describe("case routes", () => {
  it("checks JWKS and forwards the verified original JWT and only the server proof", async () => {
    const { app, send } = appFixture({ writeProof: "server-proof-fixture" });
    const jwt = await sign();
    const headers = { Authorization: `Bearer ${jwt}`, "X-Guest-Token": "G".repeat(43) };
    const found = await app.request(path, { headers });
    expect(found.status).toBe(404);
    expect(found.headers.get("cache-control")).toBe("no-store");
    const saved = await app.request(path + "/timeline", {
      method: "PUT", headers, body: JSON.stringify({ events: [{
        date: "2026-12-08", what: "Bank account number is 12345678.", source: "user", approved: true,
      }] }),
    });
    expect(saved.status).toBe(200);
    expect(saved.headers.get("cache-control")).toBe("no-store");
    expect(send).toHaveBeenCalledTimes(3);
    expect(String(send.mock.calls[0][0])).toBe(backendUrl + "/auth/jwks");
    const jwksHeaders = new Headers(send.mock.calls[0][1]?.headers);
    expect(jwksHeaders.get("apikey")).toBe("public-fixture");
    expect(jwksHeaders.get("authorization")).toBeNull();
    const [readUrl, read] = send.mock.calls[1];
    expect(String(readUrl)).toBe(backendUrl + "/rest/rpc/read_case_snapshot");
    expect(JSON.parse(String(read?.body))).toEqual({ case_id: caseId });
    const [writeUrl, write] = send.mock.calls[2];
    expect(String(writeUrl)).toBe(backendUrl + "/rest/rpc/replace_case_timeline");
    for (const call of [read, write]) {
      const rpcHeaders = new Headers(call?.headers);
      expect(rpcHeaders.get("authorization")).toBe(`Bearer ${jwt}`);
      expect(rpcHeaders.get("x-guest-token")).toBeNull();
      expect(rpcHeaders.get("apikey")).toBe("public-fixture");
    }
    expect(JSON.parse(String(write?.body))).toEqual({
      case_id: caseId, p_proof: "server-proof-fixture",
      events: [{ date: "2026-12-08", what: "Bank account number is [hidden].", source: "user", approved: true }],
    });
  });

  it("rejects forged, expired, wrong-issuer, wrong-audience and blank-subject tokens before any data call", async () => {
    const { app, send } = appFixture();
    const badTokens = await Promise.all([
      sign({ forged: true }), sign({ expires: 1 }), sign({ issuer: "https://wrong.example" }),
      sign({ audience: "https://wrong.example" }), sign({ subject: " " }),
    ]);
    for (const token of badTokens) {
      const response = await app.request(path, {
        headers: { Authorization: `Bearer ${token}`, "X-Guest-Token": "G".repeat(43) },
      });
      expect(response.status).toBe(401);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.json()).toEqual({ error: {
        code: "unauthorized", message: "Sign in or open the sample case.",
      } });
    }
    expect((await app.request(path)).status).toBe(401);
    expect(send).toHaveBeenCalledTimes(1);
    expect(String(send.mock.calls[0][0])).toBe(backendUrl + "/auth/jwks");
  });

  it("fails closed for unsafe backend URLs and a missing proof", async () => {
    const headers = { Authorization: `Bearer ${await sign()}` };
    const misconfigured = appFixture({ backendUrl: "http://backend.example" });
    expect((await misconfigured.app.request(path, { headers })).status).toBe(401);
    expect(misconfigured.send).not.toHaveBeenCalled();
    const missingKey = appFixture({ publishableKey: undefined });
    expect((await missingKey.app.request(path, { headers })).status).toBe(401);
    expect(missingKey.send).not.toHaveBeenCalled();
    const { app, send } = appFixture();
    const denied = await app.request(path + "/timeline", { method: "PUT", headers, body: '{"events":[]}' });
    expect(denied.status).toBe(403);
    expect(denied.headers.get("cache-control")).toBe("no-store");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("returns contract errors for oversized or malformed bodies without calling the database", async () => {
    const { app, send } = appFixture();
    const headers = { "X-Guest-Token": "G".repeat(43) };
    const oversized = await app.request(path + "/timeline", {
      method: "PUT", headers: { ...headers, "content-length": "1" }, body: "x".repeat(256 * 1024 + 1),
    });
    expect(oversized.status).toBe(413);
    expect(oversized.headers.get("cache-control")).toBe("no-store");
    expect(await oversized.json()).toMatchObject({ error: { code: "too_large" } });
    const malformed = await app.request(path + "/timeline", { method: "PUT", headers, body: '{"events":[' });
    expect(malformed.status).toBe(400);
    expect(await malformed.json()).toMatchObject({ error: { code: "invalid_input" } });
    expect(send).not.toHaveBeenCalled();
  });
});
