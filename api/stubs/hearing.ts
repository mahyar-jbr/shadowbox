// Deterministic hearing and delivery-scoring scripts for the local stubs.
import { SCORE_CAPTION, TIME_LIMITS_SEC } from "../contract.ts";
import type { AiSpeaker, CaseDetails, FeedbackReq, Phase, RoundStepRes, ScoreRes, Turn } from "../contract.ts";
import { referralFor } from "../../ai/src/guard.ts";
import { maskNumbers } from "../../db/mask.ts";
import { invalid, limitMessage, serverMessage, StubError } from "./input.ts";

type Reply = { speaker: AiSpeaker; text: string; questionId?: string };

export type ScriptedRound = {
  id: string;
  startedAt: string;
  userTurns: number;
  repliesByTurnId: Map<string, RoundStepRes>;
  transcript: Turn[];
  done: boolean;
  score?: ScoreRes;
  feedback?: FeedbackReq;
};

function step(round: ScriptedRound, replies: Reply[], rest: Partial<RoundStepRes> = {}): RoundStepRes {
  const turns = replies.map((reply, index) => ({ ...reply, seq: round.transcript.length + 1 + index }));
  round.transcript.push(...turns);
  return {
    roundId: round.id,
    replies: turns,
    phase: "applicant_case",
    next: { turn: "answer", timeLimitSec: TIME_LIMITS_SEC.answer },
    guard: null,
    roundDone: false,
    ...rest,
  };
}

export function openRound(round: ScriptedRound, details: CaseDetails, phase: Phase): RoundStepRes {
  const file = details.fileNumber ? ` file ${details.fileNumber}` : " your practice hearing";
  const address = details.unitAddress ? `, for ${details.unitAddress}` : "";
  return step(round, [{
    speaker: "adjudicator",
    text: `This is${file}${address}. Who is here for the tenant?`,
    questionId: "t6.roll_call.tenant",
  }], { phase });
}

export function takeTurn(round: ScriptedRound, clientTurnId: string, text: string, spokenMs?: number): RoundStepRes {
  const saved = round.repliesByTurnId.get(clientTurnId);
  if (saved) return saved;
  if (round.done) invalid("This round is over. Start a new one.");

  const command = text.toLowerCase();
  if (command.includes("test 429")) throw new StubError(429, "rate_limited", limitMessage);
  if (command.includes("test error")) throw new StubError(500, "server_error", serverMessage);

  const guard = command.includes("test distress") ? "distress"
    : /\bshould i\b|\bwill i win\b/.test(command) ? "advice_request" : null;
  round.transcript.push({ seq: round.transcript.length + 1, speaker: "user", text: maskNumbers(text), spokenMs });
  round.userTurns++;
  round.done = round.userTurns >= 5;
  const finish: Partial<RoundStepRes> = round.done ? { phase: "closing", next: null, roundDone: true } : {};

  let res: RoundStepRes;
  if (guard) {
    const replies: Reply[] = guard === "distress" ? [] : [{
      speaker: "adjudicator",
      text: "I can't give advice in a hearing. Let's keep going when you're ready.",
    }];
    res = step(round, replies, { guard, referral: referralFor(guard), ...finish });
  } else if (round.userTurns === 2) {
    res = step(round, [
      { speaker: "other_side", text: "We sent someone as soon as we heard." },
      {
        speaker: "adjudicator",
        text: "Do you have any questions for the landlord's representative?",
        questionId: "t6.respondent.questions_for",
      },
    ], { phase: "respondent_case", next: { turn: "question", timeLimitSec: TIME_LIMITS_SEC.question } });
  } else if (round.done) {
    res = step(round, [{ speaker: "adjudicator", text: "Thank you. That's the end of this practice round." }], finish);
  } else {
    const turn = round.userTurns === 1 ? "opening" : "answer";
    res = step(round, [{
      speaker: "adjudicator",
      text: "When did you first tell the landlord about the problem, and how?",
      questionId: "t6.applicant.told_landlord",
    }], { next: { turn, timeLimitSec: TIME_LIMITS_SEC[turn] } });
  }
  round.repliesByTurnId.set(clientTurnId, res);
  return res;
}

const DATE = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b|\b\d{4}-\d{2}-\d{2}\b/i;
const EXHIBIT = /\bexhibit\s+\d+\b/i;
const EVIDENCE = /\b(text|photo|photos|picture|email|bill|notice|letter|exhibit|screenshot)\b/i;
const EVENT = /\b(stopped|started|texted|emailed|called|told|came|fixed|broke|sent|visited|showed|happened|reported)\b/i;

/** Same delivery-only checks as the browser mock, using the masked transcript. */
export function scoreRound(round: ScriptedRound): ScoreRes {
  if (round.score) return round.score;
  const texts = round.transcript.filter((turn) => turn.speaker === "user").map((turn) => turn.text);
  const events = texts.filter((t) => EVENT.test(t) || DATE.test(t));
  const evidence = texts.filter((t) => EVIDENCE.test(t));
  const share = (hits: number, of: number) => of ? Math.round(25 * hits / of) : 25;
  const checks = {
    dates: share(events.filter((t) => DATE.test(t)).length, events.length),
    exhibits: share(evidence.filter((t) => EXHIBIT.test(t)).length, evidence.length),
    answers: texts.length ? 20 : 0,
    time: share(texts.filter((t) => t.trim().split(/\s+/).length <= 150).length, texts.length),
  };
  const quote = (line: string) => {
    const words = line.trim().split(/\s+/);
    return words.length > 12 ? `${words.slice(0, 12).join(" ")}...` : line.trim();
  };
  const highlights: ScoreRes["highlights"] = [];
  const undated = events.find((t) => !DATE.test(t));
  const unnumbered = evidence.find((t) => !EXHIBIT.test(t) && t !== undated);
  if (undated) highlights.push({ quote: quote(undated), note: "This answer didn't say when it happened." });
  if (unnumbered) highlights.push({ quote: quote(unnumbered), note: "This mentions evidence without its exhibit number." });
  round.done = true;
  round.score = {
    clarity: checks.dates + checks.exhibits + checks.answers + checks.time,
    checks,
    highlights,
    caption: SCORE_CAPTION,
    metricsId: crypto.randomUUID(),
  };
  return round.score;
}
