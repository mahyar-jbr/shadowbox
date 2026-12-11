/**
 * The cast's faces (SB-89, D101). A face comes from the part of the hearing and who is speaking,
 * set here in code before a line is known. It never comes from the score, the four checks, what
 * the person said, whether they answered or how long they took, and the AI never picks one: the
 * same moment gets the same face for everyone, so no face can hint at how strong a case is.
 */
import type { AiSpeaker, Phase, RoundStepRes } from "../../../api/contract";

export type Expression = "neutral" | "attentive" | "thinking" | "speaking" | "firm" | "skeptical" | "impatient" | "quiet";

/** A speaker's face: the expression, and whether the mouth is saying a line. */
export type Face = { expression: Expression; talking: boolean };

/**
 * What a line is, from the shape of the step it came in: the line that turns down a request for
 * advice (it comes first when the step carries the free legal help card), the rep's question to
 * the person (the step's last line, when the person answers next), or any other line.
 */
export type CastLine = { speaker: AiSpeaker; phase: Phase; kind: "line" | "ask" | "advice" };

export function castLines(step: Pick<RoundStepRes, "replies" | "phase" | "next" | "referral">): (CastLine | null)[] {
  const last = step.replies.length - 1;
  return step.replies.map((reply, i) => {
    if (reply.speaker === "user") return null;
    const kind =
      i === 0 && step.referral?.kind === "legal_help"
        ? "advice"
        : i === last && reply.speaker === "other_side" && step.next?.turn === "answer"
          ? "ask"
          : "line";
    return { speaker: reply.speaker, phase: step.phase, kind };
  });
}

export type CastMoment = {
  /** Paused, or held at the crisis pause. */
  paused: boolean;
  /** The line being said now, aloud or by the mouths alone. */
  line: CastLine | null;
  /** Getting the reply. */
  waiting: boolean;
  /** The person's turn: they're answering, by voice or by typing. */
  answering: boolean;
  /** The rep's one moment of impatience, while the adjudicator explains how the hearing will run. */
  impatient: boolean;
};

const face = (expression: Expression, talking = false): Face => ({ expression, talking });

/** Both faces for a moment of the round (the studio's table in design-wip/cast/SB-89-handoff.md). */
export function castFaces(m: CastMoment): Record<AiSpeaker, Face> {
  // Paused, the crisis pause and the advice line: quiet faces, and nobody moves
  if (m.paused || m.line?.kind === "advice") return { adjudicator: face("quiet"), other_side: face("quiet") };
  const rep = face(m.impatient ? "impatient" : "neutral");
  if (m.line?.speaker === "adjudicator") return { adjudicator: face("speaking", true), other_side: rep };
  if (m.line?.speaker === "other_side") {
    // Every question the rep asks gets the same skeptical face, whatever came before it
    if (m.line.kind === "ask") return { adjudicator: face("neutral"), other_side: face("skeptical", true) };
    const early = m.line.phase === "roll_call" || m.line.phase === "procedure";
    return { adjudicator: face(early ? "neutral" : "attentive"), other_side: face(early ? "speaking" : "firm", true) };
  }
  if (m.waiting) return { adjudicator: face("thinking"), other_side: rep };
  if (m.answering) return { adjudicator: face("attentive"), other_side: rep };
  return { adjudicator: face("neutral"), other_side: rep };
}
