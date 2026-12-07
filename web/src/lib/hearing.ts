import type { CaseType, NextTurn, Phase, Speaker } from "../../../api/contract";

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
