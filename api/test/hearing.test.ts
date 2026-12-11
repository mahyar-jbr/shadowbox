import { createHash } from "node:crypto";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.ts";
import type { AiStep, CaseRes, RoundStepRes, Turn } from "../contract.ts";
import type { HearingAI } from "../src/hearing.ts";

const id = "c1050044-13ee-4b0c-ba7c-20e122640770";
const retryId = "6e9d9493-7d49-4948-8cf2-f10b99210645";
const guestToken = "X".repeat(43);
const guest = { "X-Guest-Token": guestToken };
const backendUrl = "https://backend.example";
const env = { backendUrl, publishableKey: "public-key", writeProof: "server-proof", awsRegion: "us-east-1", version: "test" };
const step: AiStep = {
  phase: "applicant_case", guard: null, next: { turn: "answer", timeLimitSec: 60 },
  roundDone: false, replies: [{ speaker: "adjudicator", text: "Please tell me more.", questionId: "fixture.question" }],
};
const snapshot: CaseRes = {
  id, type: "LTB_T6", title: "Practice case", details: {}, deleteAfter: "2026-12-10T00:00:00Z",
  canExtendDelete: false, notes: "Confidential notes",
  timeline: [
    { id, date: "2026-12-01", what: "A confirmed fact.", source: "user", approved: true },
    { id, date: "2026-12-02", what: "An unapproved fact.", source: "ai", approved: false },
  ],
  exhibits: [{ id, number: 1, title: "Photo", status: "read", fileUrl: "/sample/exhibit.jpg" }],
  rounds: [],
};

function hearingAi() {
  return {
    openRound: vi.fn<HearingAI["openRound"]>().mockResolvedValue(step),
    turn: vi.fn<HearingAI["turn"]>().mockResolvedValue(step),
    score: vi.fn(),
  };
}

function post(body: object, headers: HeadersInit = guest): RequestInit {
  return { method: "POST", headers, body: JSON.stringify(body) };
}

beforeEach(() => {
  vi.stubEnv("AWS_PROFILE", undefined);
  vi.stubEnv("AWS_ACCESS_KEY_ID", "fixture-access");
  vi.stubEnv("AWS_SECRET_ACCESS_KEY", "fixture-secret");
  vi.stubEnv("AWS_SESSION_TOKEN", undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe("Hono hearing routes", () => {
  it("sends only approved case facts to the AI and signs a guest's opening with the digest", async () => {
    const result = { ...step, roundId: id, replies: [{ ...step.replies[0], seq: 1 }] };
    const send = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(snapshot))
      .mockResolvedValueOnce(Response.json({ status: "saved", response: result }));
    const ai = hearingAi();
    const app = createApp({ ...env, fetch: send }, undefined, ai);
    const response = await app.request("/rounds", post({ caseId: id, mode: "voice", phase: "applicant_case" }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(result);
    expect(ai.openRound).toHaveBeenCalledExactlyOnceWith({
      caseType: "LTB_T6", title: "Practice case", details: {}, hearingDate: undefined,
      events: [{ date: "2026-12-01", what: "A confirmed fact.", exhibitNumber: undefined }],
      exhibits: [{ number: 1, title: "Photo", date: undefined }],
    }, { startPhase: "applicant_case" });
    for (const [, req] of send.mock.calls) {
      const headers = new Headers(req?.headers);
      expect(headers.get("authorization")).toMatch(/^AWS4-HMAC-SHA256 /);
      expect(headers.get("x-guest-token")).toBeNull();
      expect(JSON.parse(String(req?.body))).toMatchObject({
        case_id: id, token_digest: `\\x${createHash("sha256").update(guestToken).digest("hex")}`,
      });
      expect(String(req?.body)).not.toContain(guestToken);
      expect(String(req?.body)).not.toContain("p_proof");
    }
  });

  it("verifies a signed-in JWT and masks user text before AI and D77 persistence", async () => {
    const { privateKey, publicKey } = await generateKeyPair("ES256");
    const jwt = await new SignJWT({}).setProtectedHeader({ alg: "ES256", kid: "fixture" })
      .setIssuer(backendUrl).setAudience(backendUrl).setSubject("fictional-owner")
      .setExpirationTime("1m").sign(privateKey);
    const transcript = [{ ...step.replies[0], seq: 1 }];
    const result = { ...step, roundId: id, replies: [{ ...step.replies[0], seq: 3 }] };
    const send = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ keys: [{ ...await exportJWK(publicKey), kid: "fixture", alg: "ES256" }] }))
      .mockResolvedValueOnce(Response.json({ status: "ready", phase: step.phase, turns: transcript, snapshot }))
      .mockResolvedValueOnce(Response.json({ status: "saved", response: result }));
    const ai = hearingAi();
    const app = createApp({ ...env, fetch: send }, undefined, ai);
    const response = await app.request("/turn", post({
      roundId: id, clientTurnId: retryId, text: "Bank account number is 12345678.", spokenMs: 1200,
    }, { Authorization: `Bearer ${jwt}`, ...guest }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(result);
    expect(ai.turn.mock.calls[0].slice(1)).toEqual([
      { phase: step.phase, turns: transcript }, "Bank account number is [hidden].",
    ]);
    const [, read, write] = send.mock.calls;
    expect(new Headers(read[1]?.headers).get("authorization")).toBe(`Bearer ${jwt}`);
    expect(new Headers(write[1]?.headers).get("authorization")).toBe(`Bearer ${jwt}`);
    expect(JSON.parse(String(read[1]?.body))).not.toHaveProperty("p_proof");
    expect(JSON.parse(String(write[1]?.body))).toEqual({
      round_id: id, client_turn_id: retryId, expected_seq: 1, spoken_ms: 1200,
      user_text: "Bank account number is [hidden].", p_proof: "server-proof",
      step: { ...step, replies: result.replies },
    });
  });

  it.each([
    { label: "replays the persisted step for simultaneous identical IDs", otherId: retryId },
    { label: "returns 409 without recomputing when distinct IDs race", otherId: "26c962da-7fe4-4d4f-8e11-05327ef7411a" },
  ])("$label", async ({ otherId }) => {
    const opening: Turn = { ...step.replies[0], seq: 1 };
    let turns: Turn[] = [opening];
    const receipts = new Map<string, RoundStepRes>();
    const send = vi.fn<typeof fetch>().mockImplementation(async (url, req) => {
      const args = JSON.parse(String(req?.body));
      const saved = receipts.get(args.client_turn_id);
      if (saved) return Response.json({ status: "saved", response: saved });
      if (String(url).endsWith("/hearing_turn_context")) {
        return Response.json({ status: "ready", phase: step.phase, turns, snapshot });
      }
      expect(String(url)).toBe(backendUrl + "/rest/rpc/save_hearing_turn");
      if (args.expected_seq !== turns.at(-1)?.seq) return Response.json({ status: "changed" });
      const response: RoundStepRes = { ...args.step, roundId: id };
      turns = [...turns, { seq: args.expected_seq + 1, speaker: "user", text: args.user_text }, ...response.replies];
      receipts.set(args.client_turn_id, response);
      return Response.json({ status: "saved", response });
    });
    const ai = hearingAi();
    let releaseBoth!: () => void;
    const bothComputing = new Promise<void>((resolve) => { releaseBoth = resolve; });
    ai.turn.mockImplementation(async (_facts, _round, text) => {
      if (ai.turn.mock.calls.length === 2) releaseBoth();
      await bothComputing;
      return { ...step, replies: [{ ...step.replies[0], text: "Reply to " + text }] };
    });
    const app = createApp({ ...env, fetch: send }, undefined, ai);
    const responses = await Promise.all([
      app.request("/turn", post({ roundId: id, clientTurnId: retryId, text: "First answer." })),
      app.request("/turn", post({ roundId: id, clientTurnId: otherId, text: "Second answer." })),
    ]);
    expect(ai.turn.mock.calls.map((call) => call[1].turns)).toEqual([[opening], [opening]]);
    expect(send).toHaveBeenCalledTimes(4);
    expect(receipts.size).toBe(1);
    expect(responses.every((response) => response.headers.get("cache-control") === "no-store")).toBe(true);
    if (otherId === retryId) {
      expect(responses.map((response) => response.status)).toEqual([200, 200]);
      for (const response of responses) expect(await response.json()).toEqual(receipts.get(retryId));
    } else {
      const [saved, rejected] = responses.sort((a, b) => a.status - b.status);
      expect(saved.status).toBe(200);
      expect(await saved.json()).toEqual([...receipts.values()][0]);
      expect(rejected.status).toBe(409);
      expect(await rejected.json()).toEqual({ error: {
        code: "invalid_input", message: "The round changed. Start a new round to keep practising.",
      } });
    }
  });

  it("returns saved replies for a retry and rejects invalid input before AI processing", async () => {
    const result = { ...step, roundId: id, roundDone: true, next: null, replies: [{ ...step.replies[0], seq: 3 }] };
    const send = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ status: "saved", response: result }));
    const ai = hearingAi();
    const app = createApp({ ...env, fetch: send }, undefined, ai);
    const req = { roundId: id, clientTurnId: retryId, text: "A retry." };
    expect((await app.request("/turn", post({ ...req, spokenMs: -1 }))).status).toBe(400);
    expect((await app.request("/turn", post({ ...req, text: "x".repeat(4001) }))).status).toBe(400);
    const oversized = await app.request("/turn", post({ ...req, text: "x".repeat(33 * 1024) }));
    expect(oversized.status).toBe(413);
    expect(oversized.headers.get("cache-control")).toBe("no-store");
    expect((await app.request("/turn", post(req, { Authorization: "Bearer invalid", ...guest }))).status).toBe(401);
    expect(send).not.toHaveBeenCalled();
    expect(await (await app.request("/turn", post(req))).json()).toEqual(result);
    expect(ai.turn).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledTimes(1);
  });
});
