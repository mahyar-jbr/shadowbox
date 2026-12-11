/**
 * POST /speech (SB-88): one AI line of the caller's own round, spoken, as MP3. The client names
 * the line by its number and never sends text, so the API speaks only lines it wrote and saved,
 * for the round's owner. Lines that are the same for everyone have static copies under /voice on
 * the site; the browser plays those itself and asks here only for the rest.
 */
import { createHash, randomUUID } from "node:crypto";
import type { Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { MAX_SPOKEN_CHARS, SpeechCapReached, type Speak, type VoicedSpeaker } from "../../ai/src/voice.ts";
import { tokenDigest } from "../../db/guest.ts";
import type { ApiError, SpeechReq } from "../contract.ts";
import type { AppEnv } from "./app.ts";
import { createUserRpc } from "./data-api.ts";
import { createServiceRpc } from "./guest-data-api.ts";
import type { HearingContext } from "./hearing.ts";
import type { createRequestAccess } from "./user-auth.ts";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const maxRequestBytes = 1024;

/** Lines one caller can ask for in an hour, per server: far above a round's 45, far below abuse. */
export const SPEECH_PER_HOUR = 300;

/** The request, or null if it isn't one. */
export function speechRequest(body: unknown): SpeechReq | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const { roundId, seq, clientTurnId } = body as Record<string, unknown>;
  if (typeof roundId !== "string" || !uuid.test(roundId)) return null;
  if (typeof seq !== "number" || !Number.isInteger(seq) || seq < 1 || seq > 1000) return null;
  if (clientTurnId !== undefined && (typeof clientTurnId !== "string" || !uuid.test(clientTurnId))) return null;
  return { roundId, seq, ...(clientTurnId ? { clientTurnId } : {}) };
}

/**
 * The AI line the request names: a reply saved with that number, from the turn the client
 * names, or from the round's transcript while the round is open. Never one of the user's turns.
 */
export function lineFor(context: HearingContext | null, seq: number): { speaker: VoicedSpeaker; text: string } | null {
  if (!context) return null;
  const turns = context.status === "saved" ? context.response.replies : context.status === "ready" ? context.turns : [];
  const turn = turns.find((t) => t.seq === seq);
  if (!turn || (turn.speaker !== "adjudicator" && turn.speaker !== "other_side")) return null;
  return { speaker: turn.speaker, text: turn.text };
}

export function registerSpeechRoutes(app: Hono, env: AppEnv, access: ReturnType<typeof createRequestAccess>, speak: Speak, now = Date.now) {
  const userRpc = createUserRpc(env);
  const guestRpc = createServiceRpc(env);
  const recent = new Map<string, { count: number; since: number }>();
  const fail = (c: Context, status: 400 | 401 | 404 | 413 | 429 | 503, code: ApiError["error"]["code"], message: string) =>
    c.json({ error: { code, message } } satisfies ApiError, status);

  /** True while the caller is under the hourly count; counts this request. */
  const allow = (caller: string) => {
    const time = now();
    if (recent.size > 5000) for (const [key, entry] of recent) if (time - entry.since >= 3_600_000) recent.delete(key);
    const entry = recent.get(caller);
    if (!entry || time - entry.since >= 3_600_000) {
      recent.set(caller, { count: 1, since: time });
      return true;
    }
    entry.count++;
    return entry.count <= SPEECH_PER_HOUR;
  };

  app.post("/speech", bodyLimit({ maxSize: maxRequestBytes, onError: (c) => fail(c, 413, "too_large", "That request is too large.") }), async (c) => {
    c.header("Cache-Control", "no-store");
    const identity = await access(c.req.raw.headers);
    if (!identity) return fail(c, 401, "unauthorized", "Sign in or open the sample case.");
    let body: unknown;
    try {
      body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await c.req.arrayBuffer()));
    } catch {
      body = undefined;
    }
    const request = speechRequest(body);
    if (!request) return fail(c, 400, "invalid_input", "Check the information and try again.");

    const caller = identity.kind === "guest"
      ? `g:${tokenDigest(identity.token)}`
      : `u:${createHash("sha256").update(identity.userId).digest("hex")}`;
    if (!allow(caller)) return fail(c, 429, "rate_limited", "You've practised a lot today. Come back tomorrow.");

    let context: HearingContext | null;
    try {
      // A made-up turn id reads the open round's transcript; the client's own turn id reads that
      // turn's saved replies, which still works after the round ends.
      const args = { round_id: request.roundId, client_turn_id: request.clientTurnId ?? randomUUID() };
      context = identity.kind === "guest"
        ? await guestRpc<HearingContext | null>("hearing_turn_context", { ...args, token_digest: tokenDigest(identity.token) })
        : await userRpc<HearingContext | null>("hearing_turn_context", identity.jwt, args);
    } catch {
      return fail(c, 503, "server_error", "The voice isn't available right now.");
    }
    const line = lineFor(context, request.seq);
    if (!line || line.text.length > MAX_SPOKEN_CHARS) return fail(c, 404, "not_found", "We couldn't find that line.");

    try {
      const audio = await speak(line.speaker, line.text);
      return c.body(audio as Uint8Array<ArrayBuffer>, 200, { "Content-Type": "audio/mpeg" });
    } catch (err) {
      // Past the day's cap the browser reads the line in the device's own voice instead.
      if (err instanceof SpeechCapReached) return fail(c, 429, "rate_limited", "The natural voices are off for now.");
      return fail(c, 503, "server_error", "The voice isn't available right now.");
    }
  });
}
