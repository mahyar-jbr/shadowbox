/** Tests for the cast's faces: every row of the studio's table, and nothing else as an input. */
import type { RoundStepRes } from "../../../api/contract";
import { castFaces, castLines, type CastLine, type CastMoment } from "./cast";

const calm: CastMoment = { paused: false, line: null, waiting: false, answering: false, impatient: false };
const faces = (m: Partial<CastMoment>) => {
  const f = castFaces({ ...calm, ...m });
  return { adjudicator: `${f.adjudicator.expression}${f.adjudicator.talking ? ", talking" : ""}`, rep: `${f.other_side.expression}${f.other_side.talking ? ", talking" : ""}` };
};
const line = (speaker: CastLine["speaker"], phase: CastLine["phase"], kind: CastLine["kind"] = "line"): CastLine => ({ speaker, phase, kind });

describe("castFaces", () => {
  it("roll call and procedure: the adjudicator speaks, then is neutral; the rep is neutral", () => {
    expect(faces({ line: line("adjudicator", "roll_call") })).toEqual({ adjudicator: "speaking, talking", rep: "neutral" });
    expect(faces({})).toEqual({ adjudicator: "neutral", rep: "neutral" });
    expect(faces({ line: line("adjudicator", "procedure"), impatient: true })).toEqual({ adjudicator: "speaking, talking", rep: "impatient" });
    expect(faces({ line: line("other_side", "roll_call") })).toEqual({ adjudicator: "neutral", rep: "speaking, talking" });
  });

  it("while the person answers, by voice or typing: attentive and neutral", () => {
    expect(faces({ answering: true })).toEqual({ adjudicator: "attentive", rep: "neutral" });
  });

  it("getting the reply: thinking and neutral", () => {
    expect(faces({ waiting: true })).toEqual({ adjudicator: "thinking", rep: "neutral" });
  });

  it("the adjudicator asks: speaking and neutral, in every part", () => {
    for (const phase of ["applicant_case", "respondent_case", "questions", "closing"] as const) {
      expect(faces({ line: line("adjudicator", phase) })).toEqual({ adjudicator: "speaking, talking", rep: "neutral" });
    }
  });

  it("the landlord's side and closing: the adjudicator attentive, the rep firm while speaking", () => {
    expect(faces({ line: line("other_side", "respondent_case") })).toEqual({ adjudicator: "attentive", rep: "firm, talking" });
    expect(faces({ line: line("other_side", "closing") })).toEqual({ adjudicator: "attentive", rep: "firm, talking" });
  });

  it("the rep asks a question: neutral, and skeptical while asking, on every question", () => {
    expect(faces({ line: line("other_side", "questions", "ask") })).toEqual({ adjudicator: "neutral", rep: "skeptical, talking" });
  });

  it("paused, the crisis pause and the advice line: quiet faces, nobody talking", () => {
    expect(faces({ paused: true, line: line("adjudicator", "applicant_case") })).toEqual({ adjudicator: "quiet", rep: "quiet" });
    expect(faces({ line: line("adjudicator", "applicant_case", "advice") })).toEqual({ adjudicator: "quiet", rep: "quiet" });
  });
});

describe("castLines", () => {
  const step = (replies: RoundStepRes["replies"], extra: Partial<RoundStepRes> = {}): RoundStepRes => ({
    roundId: "r",
    replies,
    phase: "questions",
    next: { turn: "answer", timeLimitSec: 60 },
    guard: null,
    roundDone: false,
    ...extra,
  });

  it("marks the rep's question to the person, from the step's shape alone", () => {
    const s = step([
      { seq: 9, speaker: "other_side", text: "We responded as soon as we could." },
      { seq: 10, speaker: "adjudicator", text: "Does the landlord's representative have a question for the tenant?" },
      { seq: 11, speaker: "other_side", text: "Yes. Did you contact our office in another way?" },
    ]);
    expect(castLines(s).map((l) => l?.kind)).toEqual(["line", "line", "ask"]);
  });

  it("marks the line that turns down a request for advice", () => {
    const s = step(
      [
        { seq: 5, speaker: "adjudicator", text: "I can't give advice in this hearing. Let's go back to the question." },
        { seq: 6, speaker: "adjudicator", text: "When did the problem start?" },
      ],
      { phase: "applicant_case", guard: "advice_request", referral: { kind: "legal_help", text: "Free help", links: [] } },
    );
    expect(castLines(s).map((l) => l?.kind)).toEqual(["advice", "line"]);
  });

  it("gives the same lines whatever the words say", () => {
    const a = step([{ seq: 2, speaker: "adjudicator", text: "A short answer." }]);
    const b = step([{ seq: 2, speaker: "adjudicator", text: "A very different, much longer answer about Exhibit 3." }]);
    expect(castLines(a)).toEqual(castLines(b));
  });
});
