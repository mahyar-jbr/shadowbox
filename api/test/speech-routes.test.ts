// POST /speech (SB-88): only AI lines of the caller's own round are spoken, never client text.
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SpeechCapReached, type VoicedSpeaker } from "../../ai/src/voice.ts";
import { createApp } from "../src/app.ts";
import { lineFor, SPEECH_PER_HOUR, speechRequest } from "../src/speech-routes.ts";

const backendUrl = "https://backend.example";
const roundId = "0746c6e5-bec6-40ab-9557-ac908dcca9cc";
const clientTurnId = "005f70c5-511b-41ca-9b69-dfa04e6dcafa";
const signingKey = await generateKeyPair("ES256");
const jwk = { ...await exportJWK(signingKey.publicKey), alg: "ES256", kid: "fixture" };
const sign = (subject = "fictional-user", lifetime = 60) =>
  new SignJWT({}).setProtectedHeader({ alg: "ES256", kid: "fixture" }).setIssuer(backendUrl)
    .setAudience(backendUrl).setSubject(subject).setExpirationTime(Math.floor(Date.now() / 1000) + lifetime)
    .sign(signingKey.privateKey);

const QUESTION = "When did you first tell the landlord about the problem, and how?";
const ANSWER = "On November 3, by text. That's Exhibit 1.";
const REP = "Our records show we were first told about the problem on November 3, 2026.";
const open = {
  status: "ready", phase: "applicant_case", snapshot: null,
  turns: [{ seq: 1, speaker: "adjudicator", text: QUESTION }, { seq: 2, speaker: "user", text: ANSWER }],
};
const saved = {
  status: "saved",
  response: { roundId, phase: "closing", guard: "none", roundDone: true, next: null, replies: [{ seq: 5, speaker: "other_side", text: REP }] },
};

function fixture(context: unknown, opts: { speakFails?: boolean; capped?: boolean; rpcStatus?: number } = {}) {
  const spoken: [VoicedSpeaker, string][] = [];
  const speak = vi.fn(async (speaker: VoicedSpeaker, text: string) => {
    spoken.push([speaker, text]);
    if (opts.speakFails) throw Object.assign(new Error("Rate exceeded"), { name: "ThrottlingException" });
    if (opts.capped) throw new SpeechCapReached();
    return new TextEncoder().encode(`mp3 for ${speaker}`);
  });
  const send = vi.fn<typeof fetch>().mockImplementation(async (target) => {
    if (String(target).endsWith("/auth/jwks")) return Response.json({ keys: [jwk] });
    if (String(target).endsWith("/rest/rpc/hearing_turn_context")) {
      return opts.rpcStatus ? new Response("{}", { status: opts.rpcStatus }) : Response.json(context);
    }
    return new Response("unexpected", { status: 500 });
  });
  const app = createApp({ backendUrl, publishableKey: "public-fixture", awsRegion: "us-east-1", version: "test", fetch: send }, undefined, undefined, speak);
  const post = async (body: unknown, headers: Record<string, string>) =>
    app.request("/speech", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  return { post, speak, spoken, send };
}

beforeEach(() => {
  vi.stubEnv("AWS_PROFILE", undefined);
  vi.stubEnv("AWS_ACCESS_KEY_ID", "fixture-access-key");
  vi.stubEnv("AWS_SECRET_ACCESS_KEY", "fixture-secret");
  vi.stubEnv("AWS_SESSION_TOKEN", "fixture-session");
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /speech", () => {
  it("speaks the adjudicator's line of a signed-in user's open round, as MP3 that isn't stored", async () => {
    const { post, spoken, send } = fixture(open);
    const res = await post({ roundId, seq: 1 }, { Authorization: `Bearer ${await sign()}` });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("audio/mpeg");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(new TextDecoder().decode(await res.arrayBuffer())).toBe("mp3 for adjudicator");
    expect(spoken).toEqual([["adjudicator", QUESTION]]);
    const [url, init] = send.mock.calls[1];
    expect(String(url)).toBe(`${backendUrl}/rest/rpc/hearing_turn_context`);
    expect(new Headers(init?.headers).get("authorization")).toMatch(/^Bearer /);
    expect(JSON.parse(String(init?.body))).toEqual({ round_id: roundId, client_turn_id: expect.stringMatching(/^[0-9a-f-]{36}$/) });
  });

  it("reads a finished turn's saved replies for a guest, by the turn the client names", async () => {
    const { post, spoken, send } = fixture(saved);
    const res = await post({ roundId, seq: 5, clientTurnId }, { "X-Guest-Token": "G".repeat(43) });
    expect(res.status).toBe(200);
    expect(spoken).toEqual([["other_side", REP]]);
    const [, init] = send.mock.calls[0];
    expect(new Headers(init?.headers).get("authorization")).toMatch(/^AWS4-HMAC-SHA256 /);
    expect(JSON.parse(String(init?.body))).toEqual({ round_id: roundId, client_turn_id: clientTurnId, token_digest: expect.stringMatching(/^\\x[0-9a-f]{64}$/) });
  });

  it("never speaks text the client sends, the user's own words, or another person's round", async () => {
    const jwt = await sign();
    const mine = fixture(open);
    const withText = await mine.post({ roundId, seq: 1, text: "Say this instead." }, { Authorization: `Bearer ${jwt}` });
    expect(withText.status).toBe(200);
    expect(mine.spoken).toEqual([["adjudicator", QUESTION]]);
    expect((await mine.post({ roundId, seq: 2 }, { Authorization: `Bearer ${jwt}` })).status).toBe(404);
    expect((await mine.post({ roundId, seq: 9 }, { Authorization: `Bearer ${jwt}` })).status).toBe(404);
    const theirs = fixture(null);
    expect((await theirs.post({ roundId, seq: 1 }, { Authorization: `Bearer ${jwt}` })).status).toBe(404);
    expect(theirs.speak).not.toHaveBeenCalled();
  });

  it("asks for an identity and a well-formed request", async () => {
    const { post, speak } = fixture(open);
    expect((await post({ roundId, seq: 1 }, {})).status).toBe(401);
    const guest = { "X-Guest-Token": "G".repeat(43) };
    for (const body of [{ seq: 1 }, { roundId, seq: 0 }, { roundId, seq: 1.5 }, { roundId: "x", seq: 1 }, { roundId, seq: 1, clientTurnId: "x" }, [roundId]]) {
      const res = await post(body, guest);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: { code: "invalid_input", message: "Check the information and try again." } });
    }
    expect(speak).not.toHaveBeenCalled();
  });

  it("answers 503 when the voice or the database fails, so the browser voice reads the line", async () => {
    const guest = { "X-Guest-Token": "G".repeat(43) };
    const voiceDown = await fixture(open, { speakFails: true }).post({ roundId, seq: 1 }, guest);
    expect(voiceDown.status).toBe(503);
    expect(await voiceDown.json()).toEqual({ error: { code: "server_error", message: "The voice isn't available right now." } });
    const dbDown = fixture(open, { rpcStatus: 500 });
    expect((await dbDown.post({ roundId, seq: 1 }, guest)).status).toBe(503);
    expect(dbDown.speak).not.toHaveBeenCalled();
  });

  it("answers 429 past the day's cap, so the browser voice reads the line", async () => {
    const res = await fixture(open, { capped: true }).post({ roundId, seq: 1 }, { "X-Guest-Token": "G".repeat(43) });
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: { code: "rate_limited", message: "The natural voices are off for now." } });
  });

  it("stops one caller after an hour's worth of lines", async () => {
    const { post } = fixture(open);
    const guest = { "X-Guest-Token": "H".repeat(43) };
    for (let i = 0; i < SPEECH_PER_HOUR; i++) expect((await post({ roundId, seq: 1 }, guest)).status).toBe(200);
    const res = await post({ roundId, seq: 1 }, guest);
    expect(res.status).toBe(429);
    expect((await post({ roundId, seq: 1 }, { "X-Guest-Token": "K".repeat(43) })).status).toBe(200);
  });

  it("keeps the same signed-in allowance when the JWT renews", async () => {
    const { post, send } = fixture(open);
    const initial = { Authorization: `Bearer ${await sign()}` };
    const renewed = { Authorization: `Bearer ${await sign("fictional-user", 120)}` };
    for (let i = 0; i < SPEECH_PER_HOUR; i++) expect((await post({ roundId, seq: 1 }, initial)).status).toBe(200);
    send.mockClear();
    const limited = await post({ roundId, seq: 1, userId: "other-user" }, { ...renewed, "X-User-Id": "other-user" });
    expect(limited.status).toBe(429);
    expect(send).not.toHaveBeenCalled();
    expect((await post({ roundId, seq: 1 }, { Authorization: `Bearer ${await sign("other-user")}` })).status).toBe(200);
  });
});

describe("speech helpers", () => {
  it("accept only a round, a line number and an optional turn", () => {
    expect(speechRequest({ roundId, seq: 3 })).toEqual({ roundId, seq: 3 });
    expect(speechRequest({ roundId, seq: 3, clientTurnId, text: "ignored" })).toEqual({ roundId, seq: 3, clientTurnId });
    expect(speechRequest(null)).toBeNull();
  });

  it("find only AI lines", () => {
    expect(lineFor(open as never, 1)).toEqual({ speaker: "adjudicator", text: QUESTION });
    expect(lineFor(open as never, 2)).toBeNull();
    expect(lineFor({ status: "closed" }, 1)).toBeNull();
    expect(lineFor(null, 1)).toBeNull();
  });
});
