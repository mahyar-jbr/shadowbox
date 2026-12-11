import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.ts";
import { createRequestAccess } from "../src/user-auth.ts";

const origin = "https://backend.example.test";
const subject = "verified-fictional-user";
const guestToken = "g".repeat(43);
const id = "199fc2bf-4da4-4e2f-9c4e-cf5a54934c2a";
const signingKey = await generateKeyPair("ES256");
const jwk = { ...await exportJWK(signingKey.publicKey), kid: "fixture", alg: "ES256" };

function sign(claims: { sub?: string; exp?: number }) {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "ES256", kid: jwk.kid })
    .setIssuer(origin)
    .setAudience(origin)
    .sign(signingKey.privateKey);
}

function fixture() {
  const send = vi.fn<typeof fetch>(async (url) => String(url) === origin + "/auth/jwks"
    ? Response.json({ keys: [jwk] })
    : Response.json({ unexpected: true }, { status: 500 }));
  return { send, env: { backendUrl: origin, publishableKey: "public-fixture", fetch: send, version: "test" } };
}

describe("request authentication", () => {
  it("keeps the verified subject and original token despite client identity headers", async () => {
    const { env, send } = fixture();
    const access = createRequestAccess(env);
    const jwt = await sign({ sub: subject, exp: Math.floor(Date.now() / 1000) + 60 });
    const headers = new Headers({
      Authorization: `Bearer ${jwt}`, "X-Guest-Token": guestToken, "X-User-Id": "unverified-user",
    });
    expect(await access(headers)).toEqual({ kind: "signed-in", jwt, userId: subject });
    headers.delete("Authorization");
    expect(await access(headers)).toEqual({ kind: "guest", token: guestToken });
    expect(send).toHaveBeenCalledOnce();
  });

  it("requires both a subject and an expiry on otherwise valid signed tokens", async () => {
    const { env } = fixture();
    const access = createRequestAccess(env);
    for (const claims of [{ sub: subject }, { exp: Math.floor(Date.now() / 1000) + 60 }]) {
      const jwt = await sign(claims);
      const headers = new Headers({ Authorization: `Bearer ${jwt}`, "X-Guest-Token": guestToken });
      expect(await access(headers)).toBeNull();
    }
  });

  it.each([
    ["GET", "/cases"],
    ["POST", "/cases"],
    ["PATCH", `/cases/${id}`],
    ["GET", `/cases/${id}`],
    ["PUT", `/cases/${id}/timeline`],
    ["POST", "/rounds"],
    ["POST", "/turn"],
    ["POST", "/score"],
    ["POST", "/feedback"],
    ["POST", "/speech"],
  ])("%s %s requires credentials and rejects invalid Bearer alongside guest credentials", async (method, path) => {
    const { env, send } = fixture();
    const speak = vi.fn(async () => new Uint8Array());
    const app = createApp(env, undefined, undefined, speak);
    for (const headers of [new Headers(), new Headers({ Authorization: "Bearer malformed", "X-Guest-Token": guestToken })]) {
      const res = await app.request(path, {
        method,
        headers,
        ...(method === "GET" ? {} : { body: "{}" }),
      });
      expect(res.status).toBe(401);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.json()).toMatchObject({ error: { code: "unauthorized" } });
    }
    expect(send).not.toHaveBeenCalled();
    expect(speak).not.toHaveBeenCalled();
  });
});
