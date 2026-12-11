import { randomUUID } from "node:crypto";
import type { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import { tokenDigest } from "../../db/guest.ts";
import { maskNumbers } from "../../db/mask.ts";
import { SCORE_CAPTION, type AiModule, type ApiError, type FeedbackRes, type ScoreInput, type ScoreRes } from "../contract.ts";
import type { AppEnv } from "./app.ts";
import { createUserRpc, type ScoreRpcName } from "./data-api.ts";
import { createServiceRpc } from "./guest-data-api.ts";
import type { createRequestAccess } from "./user-auth.ts";

type SavedScore = Omit<ScoreRes, "caption">;
type ScoreState = { status: "saved"; score: SavedScore } | { status: "pending" | "released" };
type ScoreClaim = ScoreState | { status: "ready"; input: ScoreInput };

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const isUuid = (value: unknown): value is string => typeof value === "string" && uuid.test(value);
const error = (code: ApiError["error"]["code"], message: string): ApiError => ({ error: { code, message } });
const unauthorized = error("unauthorized", "Sign in or open the sample case.");
const forbidden = error("forbidden", "Could not authorize the score or feedback.");
const missing = error("not_found", "We couldn't find that round.");
const pending = error("invalid_input", "The score is still being calculated. Try again in a moment.");
const failure = error("server_error", "Could not save the score or feedback. Try again in a minute.");
const tooLarge = error("too_large", "The score or feedback request is too large.");
const maxBytes = 4096;
const noStore = createMiddleware(async (c, next) => {
  c.header("Cache-Control", "no-store");
  await next();
});

const response = (score: SavedScore): ScoreRes => ({
  clarity: score.clarity, checks: score.checks, highlights: score.highlights, caption: SCORE_CAPTION, metricsId: score.metricsId,
});

export function registerScoreRoutes(app: Hono, env: AppEnv, access: ReturnType<typeof createRequestAccess>, score: AiModule["score"]) {
  const asUser = createUserRpc(env);
  const asGuest = createServiceRpc(env);
  const limit = bodyLimit({ maxSize: maxBytes, onError: (c) => c.json(tooLarge, 413) });

  for (const path of ["/score", "/feedback"] as const) {
    app.post(path, noStore, limit, async (c) => {
      const identity = await access(c.req.raw.headers);
      if (!identity) return c.json(unauthorized, 401);
      if (identity.kind === "signed-in" && !env.writeProof) return c.json(forbidden, 403);
      let body: unknown;
      try {
        const bytes = await c.req.arrayBuffer();
        if (bytes.byteLength > maxBytes) return c.json(tooLarge, 413);
        body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
      } catch {
        body = null;
      }
      const invalid = error("invalid_input", path === "/score" ? "Check the round and try again." : "Pick an answer for each question.");
      if (!body || typeof body !== "object" || Array.isArray(body)) return c.json(invalid, 400);
      const fields = body as Record<string, unknown>;
      const rpc = <T>(name: ScoreRpcName, args: object): Promise<T> => identity.kind === "guest"
        ? asGuest(name, { ...args, token_digest: tokenDigest(identity.token) })
        : asUser(name, identity.jwt, { ...args, p_proof: env.writeProof });

      try {
        if (path === "/feedback") {
          const { metricsId, morePrepared, feltLikeAdvice } = fields;
          if (Object.keys(fields).length !== 3 || !isUuid(metricsId) ||
            typeof morePrepared !== "number" || !Number.isInteger(morePrepared) || morePrepared < 1 || morePrepared > 5 ||
            typeof feltLikeAdvice !== "boolean") return c.json(invalid, 400);
          const saved = await rpc<FeedbackRes | null>("save_round_feedback", {
            metrics_id: metricsId, more_prepared: morePrepared, felt_like_advice: feltLikeAdvice,
          });
          return saved?.saved === true ? c.json({ saved: true } satisfies FeedbackRes) : c.json(missing, 404);
        }

        if (Object.keys(fields).length !== 1 || !isUuid(fields.roundId)) return c.json(invalid, 400);
        const claimArgs = { round_id: fields.roundId, claim_id: randomUUID() };
        const claim = await rpc<ScoreClaim | null>("claim_round_score", claimArgs);
        if (!claim) return c.json(missing, 404);
        if (claim.status === "saved") return c.json(response(claim.score));
        if (claim.status !== "ready") return c.json(pending, 409);

        try {
          const { caseType, transcript, exhibits } = claim.input;
          const result = await score({ caseType,
            transcript: transcript.map((turn) => ({ ...turn, text: maskNumbers(turn.text) })),
            exhibits: exhibits.map(({ number, title }) => ({ number, title: maskNumbers(title) })),
          });
          const safeText = (text: string) => Array.from(maskNumbers(text)).slice(0, 500).join("");
          const saved = await rpc<ScoreState | null>("finish_round_score", { ...claimArgs, result: {
            checks: result.checks, highlights: result.highlights.map(({ quote, note }) => ({ quote: safeText(quote), note: safeText(note) })),
          } });
          if (!saved) return c.json(missing, 404);
          return saved.status === "saved" ? c.json(response(saved.score)) : c.json(pending, 409);
        } catch (error) {
          // If a failed response reached us after a commit, the database keeps the saved score.
          await rpc("finish_round_score", { ...claimArgs, result: null }).catch(() => undefined);
          throw error;
        }
      } catch (cause) {
        const status = cause && typeof cause === "object" && "status" in cause ? cause.status : undefined;
        if (status === 401) return c.json(unauthorized, 401);
        if (status === 403) return c.json(forbidden, 403);
        return c.json(failure, 500);
      }
    });
  }
}
