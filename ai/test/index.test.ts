// Tests for createAi(), the code-only module: contract shapes from each function.
import { describe, expect, it } from "vitest";
import { LIMITS, type CaseFacts, type RoundState, type Turn } from "../../api/contract.ts";
import { createAi } from "../src/index.ts";

const facts: CaseFacts = {
  caseType: "LTB_T6",
  title: "No heat in Unit 4 (sample case)",
  details: {},
  events: [{ date: "2026-11-03", what: "The tenant texts the property manager.", exhibitNumber: 1 }],
  exhibits: [{ number: 1, title: "Text to the property manager", date: "2026-11-03" }],
};

describe("createAi, code only", () => {
  const ai = createAi();

  it("opens a round at roll call, expecting an answer", async () => {
    const step = await ai.openRound(facts);
    expect(step.phase).toBe("roll_call");
    expect(step.replies[0]).toMatchObject({ speaker: "adjudicator", questionId: "t6.roll_call.open" });
    expect(step.next).toEqual({ turn: "answer", timeLimitSec: 60 });
    expect(step.roundDone).toBe(false);
    expect(step.guard).toBeNull();
  });

  it("keeps going, then ends the round at the user-turn limit", async () => {
    const userTurn = (seq: number): Turn => ({ seq, speaker: "user", text: "An answer." });
    const early: RoundState = { phase: "applicant_case", turns: [userTurn(1)] };
    expect((await ai.turn(facts, early, "My answer")).roundDone).toBe(false);

    const turns = Array.from({ length: LIMITS.userTurnsPerRound - 1 }, (_, i) => userTurn(i + 1));
    const last = await ai.turn(facts, { phase: "questions", turns }, "My last answer");
    expect(last).toMatchObject({ roundDone: true, next: null, phase: "closing" });
  });

  it("returns reader and score results in the contract's shape", async () => {
    const read = await ai.readEvidence({
      caseType: "LTB_T6",
      exhibitNumber: 3,
      file: { s3Key: "cases/u/c/exhibits/e.jpg", contentType: "image/jpeg", fileName: "IMG_0001.jpg" },
    });
    expect(read).toMatchObject({ title: "Exhibit 3", events: [] });
    const score = await ai.score({ caseType: "LTB_T6", transcript: [], exhibits: [] });
    expect(Object.keys(score.checks).sort()).toEqual(["answers", "dates", "exhibits", "time"]);
  });
});
