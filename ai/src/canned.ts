// Canned answers with the contract's shapes, so the routes can be built and tested
// before the hearing logic (SB-43), the replies (SB-17), the reader and the scorer land.
// Nothing here calls Nova.
import {
  LIMITS,
  TIME_LIMITS_SEC,
  type AiModule,
  type AiStep,
  type CaseFacts,
  type ReadEvidenceInput,
  type ReadEvidenceResult,
  type RoundState,
  type ScoreInput,
  type ScoreResult,
} from "../../api/contract.ts";

const answer = { turn: "answer", timeLimitSec: TIME_LIMITS_SEC.answer } as const;

export async function cannedOpenRound(_facts: CaseFacts): Promise<AiStep> {
  return {
    replies: [
      {
        speaker: "adjudicator",
        text: "Good morning. This is a tenant application about maintenance. Who is here for the tenant?",
        questionId: "t6.roll_call.open",
      },
    ],
    phase: "roll_call",
    next: answer,
    roundDone: false,
    guard: null,
  };
}

export async function cannedTurn(_facts: CaseFacts, round: RoundState, _userText: string): Promise<AiStep> {
  const userTurns = round.turns.filter((t) => t.speaker === "user").length + 1;
  if (userTurns >= LIMITS.userTurnsPerRound) {
    return {
      replies: [{ speaker: "adjudicator", text: "Thank you both. That's the end of this practice round." }],
      phase: "closing",
      next: null,
      roundDone: true,
      guard: null,
    };
  }
  return {
    replies: [
      {
        speaker: "adjudicator",
        text: "Thank you. What did the landlord do after you told them?",
        questionId: "t6.applicant.landlord_response",
      },
    ],
    phase: round.phase,
    next: answer,
    roundDone: false,
    guard: null,
  };
}

export async function cannedReadEvidence(input: ReadEvidenceInput): Promise<ReadEvidenceResult> {
  return {
    title: `Exhibit ${input.exhibitNumber}`,
    summary: "A file the user uploaded. The reader isn't connected yet.",
    maskedText: "",
    events: [],
  };
}

export async function cannedScore(_input: ScoreInput): Promise<ScoreResult> {
  return { checks: { dates: 0, exhibits: 0, answers: 0, time: 0 }, highlights: [] };
}

export const cannedAi: AiModule = {
  openRound: cannedOpenRound,
  turn: cannedTurn,
  readEvidence: cannedReadEvidence,
  score: cannedScore,
};
