import { createHash } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createAi, createModelAi, type ConverseFn } from "../../ai/src/index.ts";
import { SCORE_CAPTION, type ScoreResult } from "../contract.ts";
import { createApp } from "../src/app.ts";

const roundId = "194a7759-a58e-4589-b781-07b51fda25ff";
const metricsId = "e0356276-d423-45fa-8589-051c8049a331";
const token = "X".repeat(43);
const digest = "\\x" + createHash("sha256").update(token).digest("hex");
const env = { backendUrl: "https://backend.example", awsRegion: "us-east-1", version: "test" };
const opening = { status: "ready", input: { caseType: "LTB_T6", transcript: [
  { seq: 1, speaker: "adjudicator", text: "What happened?", questionId: "t6.applicant.problem" },
  { seq: 2, speaker: "user", text: "My bank account number is 12345678." },
], exhibits: [] } };
const aiScore: ScoreResult = { checks: { dates: 0, exhibits: 5, answers: 15, time: 25 },
  highlights: [{ quote: "Account number is 12345678.", note: "Add the date." }] };
const score = { ...aiScore, clarity: 45, metricsId,
  highlights: [{ quote: "Account number is [hidden].", note: "Add the date." }] };
const receipt = { status: "saved", score };
function request(body: unknown, headers: HeadersInit = { "X-Guest-Token": token }) {
  return { method: "POST", headers, body: JSON.stringify(body) };
}

beforeEach(() => {
  vi.stubEnv("AWS_PROFILE", undefined);
  vi.stubEnv("AWS_ACCESS_KEY_ID", "fixture-access");
  vi.stubEnv("AWS_SECRET_ACCESS_KEY", "fixture-secret");
  vi.stubEnv("AWS_SESSION_TOKEN", undefined);
});
afterEach(() => vi.unstubAllEnvs());

it("masks scorer input and highlights, returns the exact caption and never scores a replay", async () => {
  const send = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(opening))
    .mockResolvedValueOnce(Response.json(receipt))
    .mockResolvedValueOnce(Response.json(receipt));
  const scorer = vi.fn().mockResolvedValue(aiScore);
  const app = createApp({ ...env, fetch: send }, undefined, { ...createAi(), score: scorer });
  const http = await app.request("/score", request({ roundId }));
  expect(http.status).toBe(200);
  expect(http.headers.get("cache-control")).toBe("no-store");
  expect(await http.json()).toEqual({ ...score, caption: SCORE_CAPTION });
  expect(await (await app.request("/score", request({ roundId }))).json()).toEqual({ ...score, caption: SCORE_CAPTION });
  expect(scorer).toHaveBeenCalledTimes(1);
  expect(scorer.mock.calls[0][0].transcript[1].text).toBe("My bank account number is [hidden].");
  const read = JSON.parse(String(send.mock.calls[0][1]?.body));
  const write = JSON.parse(String(send.mock.calls[1][1]?.body));
  expect(write).toEqual({ round_id: roundId, claim_id: read.claim_id, token_digest: digest,
    result: { checks: score.checks, highlights: score.highlights } });
  expect(String(send.mock.calls[1][1]?.body)).not.toContain(token);
});

it("persists the answer check from the configured model scorer", async () => {
  const converse = vi.fn<ConverseFn>().mockResolvedValue({
    $metadata: {},
    output: { message: { role: "assistant", content: [{ toolUse: {
      toolUseId: "fixture", name: "result", input: { verdicts: [{ i: 1, answered: "no" }] },
    } }] } },
    stopReason: "tool_use",
    usage: { inputTokens: 25, outputTokens: 10, totalTokens: 35 },
    metrics: { latencyMs: 5 },
  });
  const log = vi.fn();
  const send = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(opening))
    .mockImplementationOnce(async (_target, request) => {
      const { result } = JSON.parse(String(request?.body)) as { result: ScoreResult };
      const clarity = Object.values(result.checks).reduce((total, points) => total + points, 0);
      return Response.json({ status: "saved", score: { ...result, clarity, metricsId } });
    });
  const app = createApp({ ...env, fetch: send }, undefined, createModelAi({ converse, log }));
  const result = await app.request("/score", request({ roundId }));
  expect(result.status).toBe(200);
  expect((await result.json()).checks.answers).toBe(0);
  expect(converse).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(converse.mock.calls[0])).not.toContain("12345678");
  expect(log).toHaveBeenCalledWith(expect.objectContaining({ job: "scorer", outcome: "ok" }));
});

it("lets only one concurrent request score and releases a failed calculation", async () => {
  const send = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(opening))
    .mockResolvedValueOnce(Response.json({ status: "pending" }))
    .mockResolvedValueOnce(Response.json({ status: "released" }))
    .mockResolvedValueOnce(Response.json(opening))
    .mockResolvedValueOnce(Response.json(receipt));
  let entered!: () => void;
  let fail!: () => void;
  const started = new Promise<void>((resolve) => { entered = resolve; });
  const scorer = vi.fn().mockImplementationOnce(() => {
    entered();
    return new Promise((_, reject) => { fail = () => reject(new Error("Fictional scorer failure.")); });
  }).mockResolvedValueOnce(aiScore);
  const app = createApp({ ...env, fetch: send }, undefined, { ...createAi(), score: scorer });
  const first = app.request("/score", request({ roundId }));
  await started;
  const second = await app.request("/score", request({ roundId }));
  expect(second.status).toBe(409);
  expect((await second.json()).error.code).toBe("invalid_input");
  expect(scorer).toHaveBeenCalledTimes(1);

  fail();
  expect((await first).status).toBe(500);
  const claim = JSON.parse(String(send.mock.calls[0][1]?.body));
  const released = JSON.parse(String(send.mock.calls[2][1]?.body));
  expect(released).toEqual({ ...claim, result: null });
  expect(await (await app.request("/score", request({ roundId }))).json()).toEqual({ ...score, caption: SCORE_CAPTION });
});

it("rejects extra fields, missing auth and invalid feedback before reaching the database", async () => {
  const send = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(null))
    .mockResolvedValueOnce(Response.json({ saved: true }));
  const app = createApp({ ...env, fetch: send });
  const structured = { metricsId, morePrepared: 4, feltLikeAdvice: false };
  expect((await app.request("/score", request({ roundId }, {}))).status).toBe(401);
  expect((await app.request("/score", request({ roundId, clarity: 100 }))).status).toBe(400);
  for (const invalid of [{ ...structured, comment: "Fictional" }, { ...structured, morePrepared: 2.5 },
    { ...structured, feltLikeAdvice: "false" }, { ...structured, metricsId: "bad-id" }]) {
    expect((await app.request("/feedback", request(invalid))).status).toBe(400);
  }
  expect((await app.request("/feedback", request({ ...structured, comment: "x".repeat(8192) }))).status).toBe(413);
  expect(send).not.toHaveBeenCalled();
  const refused = await app.request("/feedback", request(structured));
  expect(refused.status).toBe(404);
  expect(refused.headers.get("cache-control")).toBe("no-store");
  expect(await (await app.request("/feedback", request(structured))).json()).toEqual({ saved: true });
  expect(JSON.parse(String(send.mock.calls[1][1]?.body))).toEqual({
    metrics_id: metricsId, more_prepared: 4, felt_like_advice: false, token_digest: digest,
  });
});
