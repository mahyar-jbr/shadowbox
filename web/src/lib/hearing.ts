/** Words for the practice hearing: phase names, speaker names, answer labels and the typed word budget. */
import type { CaseType, ClarityChecks, NextTurn, NextTurnInfo, Phase, Speaker } from "../../../api/contract";
import { TYPED_WORDS_PER_MINUTE } from "../../../api/contract";

/** The LTB's public order, as the user sees it. */
export const PHASES: { id: Phase; label: string }[] = [
  { id: "roll_call", label: "Roll call" },
  { id: "procedure", label: "How the hearing will run" },
  { id: "applicant_case", label: "Tenant's side" },
  { id: "respondent_case", label: "Landlord's side" },
  { id: "questions", label: "Questions" },
  { id: "closing", label: "Closing" },
];

/** "Part 3 of 6: Tenant's side" */
export function phaseLine(phase: Phase): string {
  const index = PHASES.findIndex((p) => p.id === phase);
  const label = PHASES[index]?.label ?? "";
  return `Part ${index + 1} of ${PHASES.length}: ${label}`;
}

/** What each speaker is called on screen, for each kind of hearing. */
export function speakerName(speaker: Speaker, caseType: CaseType = "LTB_T6"): string {
  if (speaker === "user") return "You";
  if (speaker === "adjudicator") return caseType === "SMALL_CLAIMS" ? "Deputy judge" : "Adjudicator";
  return caseType === "SMALL_CLAIMS" ? "The other side" : "Landlord's representative";
}

/** The label on the answer box, so the user always knows who they're talking to. */
export function answerLabel(turn: NextTurn, caseType: CaseType = "LTB_T6"): string {
  if (turn === "question") return `Your question for the ${speakerName("other_side", caseType).toLowerCase()}`;
  const to = speakerName("adjudicator", caseType).toLowerCase();
  return turn === "opening" ? `Your opening, to the ${to}` : `Your answer to the ${to}`;
}

/** Words in a typed answer, for the word budget. */
export function wordCount(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

/** Typed turns are timed by words (D24): 60 s is about 150 words, 3 minutes about 450. */
export function wordBudget(next: NextTurnInfo): number {
  return Math.round((next.timeLimitSec * TYPED_WORDS_PER_MINUTE) / 60);
}

/** "12 of about 150 words", or, when over, "170 words. About 150 fit in one minute." */
export function budgetLine(count: number, next: NextTurnInfo): string {
  const budget = wordBudget(next);
  if (count <= budget) return `${count} of about ${budget} words`;
  const minutes = Math.round(next.timeLimitSec / 60);
  const span = minutes === 1 ? "one minute" : minutes === 3 ? "three minutes" : `${minutes} minutes`;
  return `${count} words. About ${budget} fit in ${span}.`;
}

/** The four things Clarity counts, in the order they're named everywhere: the brief, the card, the pack. */
export const CLARITY_CHECKS: { key: keyof ClarityChecks; name: string; what: string }[] = [
  { key: "dates", name: "Dates", what: "Said real dates" },
  { key: "exhibits", name: "Exhibits", what: "Named evidence by its number" },
  { key: "answers", name: "Answers", what: "Answered the question asked" },
  { key: "time", name: "Time", what: "Kept to time" },
];
