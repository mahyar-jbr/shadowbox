// Tests for Nova's part of a turn: followups, landlord positions and answers, with a fake Bedrock.
import type { ConverseCommandInput, ConverseCommandOutput } from "@aws-sdk/client-bedrock-runtime";
import { describe, expect, it } from "vitest";
import type { AiStep, CaseFacts, Phase, Turn } from "../../api/contract.ts";
import { CANADIAN_SPELLING } from "../src/config.ts";
import type { AiCallLog } from "../src/log.ts";
import { cutToWords, turnWithModel, type ModelDeps } from "../src/replies.ts";
import { openRound } from "../src/hearing.ts";

const facts: CaseFacts = {
  caseType: "LTB_T6",
  title: "No heat in Unit 4 (sample case)",
  details: { landlordName: "Example Property Management Ltd." },
  events: [
    { date: "2026-11-03", what: "The tenant texts the property manager that the heat isn't working.", exhibitNumber: 1 },
    { date: "2026-12-14", what: "The heat works again." },
  ],
  exhibits: [{ number: 1, title: "Text to the property manager" }],
};

type Kind = "judge" | "positions" | "answer" | "screen" | "lineCheck";
const kindOf = (input: ConverseCommandInput): Kind => {
  const system = input.system?.[0]?.text ?? "";
  if (system.includes("You check one thing")) return "judge";
  if (system.includes("Pick the one or two positions")) return "positions";
  if (system.includes("You screen one message")) return "screen";
  if (system.includes("You check one line")) return "lineCheck";
  return "answer";
};
// The Nova guard lets everything through unless a test says otherwise.
const guardDefaults: Partial<Record<Kind, (input: ConverseCommandInput) => unknown>> = {
  screen: () => ({ flag: "none" }),
  lineCheck: () => ({ allow: true }),
};

function tool(input: unknown): ConverseCommandOutput {
  return {
    output: { message: { role: "assistant", content: [{ toolUse: { toolUseId: "t", name: "answer", input: input as never } }] } },
    usage: { inputTokens: 900, outputTokens: 30, totalTokens: 930 },
    stopReason: "tool_use",
    metrics: { latencyMs: 400 },
    $metadata: {},
  } as ConverseCommandOutput;
}

/** A fake Bedrock: each kind of call gets the scripted answer (or error). */
function fakeNova(script: Partial<Record<Kind, (input: ConverseCommandInput) => unknown>>) {
  const calls: Kind[] = [];
  const logs: AiCallLog[] = [];
  const deps: ModelDeps = {
    converse: async (input) => {
      const kind = kindOf(input);
      calls.push(kind);
      const answer = (script[kind] ?? guardDefaults[kind])?.(input);
      if (answer instanceof Error) throw answer;
      return tool(answer ?? {});
    },
    log: (e) => logs.push(e),
  };
  return { deps, calls, logs };
}

const ok = { judge: () => ({ answered: "yes", missing: "none" }) };

/** Plays turns the way the route does, starting from `startPhase`. */
async function play(deps: ModelDeps, answers: string[], startPhase: Phase = "applicant_case") {
  const turns: Turn[] = [];
  const steps: AiStep[] = [];
  const save = (s: AiStep) => {
    steps.push(s);
    s.replies.forEach((r) => turns.push({ seq: turns.length + 1, ...r }));
  };
  save(openRound(facts, { startPhase }));
  for (const text of answers) {
    if (steps.at(-1)!.roundDone) break;
    const step = await turnWithModel(facts, { phase: steps.at(-1)!.phase, turns: [...turns] }, text, deps);
    turns.push({ seq: turns.length + 1, speaker: "user", text });
    save(step);
  }
  return { steps, turns };
}

describe("cutToWords", () => {
  it("leaves short replies alone", () => {
    expect(cutToWords("We sent someone on November 10.")).toBe("We sent someone on November 10.");
  });
  it("cuts at the end of a sentence", () => {
    const long = `First sentence here. ${"word ".repeat(45)}end.`;
    expect(cutToWords(long)).toBe("First sentence here.");
  });
  it("cuts a single long sentence at 40 words and ends it", () => {
    const out = cutToWords("word ".repeat(60));
    expect(out.split(" ")).toHaveLength(40);
    expect(out.endsWith(".")).toBe(true);
  });
});

describe("followups", () => {
  it("asks for the exact date when the answer misses it, then moves on without asking again", async () => {
    const nova = fakeNova({ judge: () => ({ answered: "no", missing: "date" }) });
    const { steps } = await play(nova.deps, ["The heat stopped.", "It was a while ago.", "Around November 3, 2026."]);
    // Opening (why filed) gets judged first, then "what exactly is the problem".
    const followup = steps.find((s) => s.replies[0]?.questionId === "t6.followup.exact_date")!;
    expect(followup.replies).toHaveLength(1);
    expect(followup.next).toEqual({ turn: "answer", timeLimitSec: 60 });
    // The turn after a followup isn't judged again, and the hearing moves to the next question.
    const after = steps[steps.indexOf(followup) + 1];
    expect(after.replies[0].questionId).toMatch(/^t6\.applicant\./);
    expect(nova.calls.filter((c) => c === "judge")).toHaveLength(2);
  });

  it("asks for the exhibit number when evidence is mentioned without one", async () => {
    const nova = fakeNova({ judge: () => ({ answered: "partly", missing: "exhibit" }) });
    const { steps } = await play(nova.deps, ["I have a photo of the thermostat."]);
    expect(steps[1].replies[0].text).toBe("Which exhibit shows that?");
  });

  it("moves on without a followup when Nova fails", async () => {
    const nova = fakeNova({ judge: () => new Error("ThrottlingException") });
    const { steps } = await play(nova.deps, ["The heat stopped on November 3, 2026."]);
    expect(steps[1].replies[0].questionId).toBe("t6.applicant.problem");
    expect(nova.logs[0]).toMatchObject({ outcome: "fallback", job: "followup" });
  });

  it("doesn't call Nova for roll call or the procedure", async () => {
    const nova = fakeNova(ok);
    await play(nova.deps, ["I'm the tenant.", "No questions."], "roll_call");
    expect(nova.calls).toEqual([]);
  });

  it("lets the rule guard answer first, with no model call", async () => {
    const nova = fakeNova(ok);
    const { steps } = await play(nova.deps, ["Should I ask for a rent abatement?"]);
    expect(steps[1].guard).toBe("advice_request");
    expect(nova.calls).toEqual([]);
  });
});

describe("the landlord's side", () => {
  const toLandlordSide = Array.from({ length: 8 }, () => "On November 3, 2026, see Exhibit 1.");

  it("uses the positions Nova picks from the bank", async () => {
    const nova = fakeNova({ ...ok, positions: () => ({ ids: ["t6.other.no_access", "t6.other.booked_quickly"] }) });
    const { steps } = await play(nova.deps, toLandlordSide);
    const side = steps.find((s) => s.replies.some((r) => r.questionId === "t6.respondent.handoff"))!;
    expect(side.replies.map((r) => r.questionId)).toEqual([
      "t6.respondent.handoff",
      "t6.other.no_access",
      "t6.other.booked_quickly",
      "t6.respondent.tenant_questions",
    ]);
  });

  it("falls back to the code's picks when Nova names positions that don't exist", async () => {
    const nova = fakeNova({ ...ok, positions: () => ({ ids: ["t6.other.you_will_lose"] }) });
    const { steps } = await play(nova.deps, toLandlordSide);
    const side = steps.find((s) => s.replies.some((r) => r.questionId === "t6.respondent.handoff"))!;
    expect(side.replies.map((r) => r.questionId)).toContain("t6.other.fixed_on");
  });

  it("answers the tenant's question in role, cut to 40 words", async () => {
    const long = `We booked a technician on November 10, 2026. ${"We also checked the boiler and the vents and the pipes. ".repeat(6)}`;
    const nova = fakeNova({ ...ok, answer: () => ({ text: long }) });
    const { steps } = await play(nova.deps, [...toLandlordSide, "Why did it take until December 14 to fix?"]);
    const i = steps.findIndex((s) => s.next?.turn === "question");
    const answer = steps[i + 1].replies[0];
    expect(answer.speaker).toBe("other_side");
    expect(answer.text.startsWith("We booked a technician on November 10, 2026.")).toBe(true);
    expect(answer.text.split(/\s+/).length).toBeLessThanOrEqual(40);
  });

  it("asks for Canadian spelling when Nova writes the landlord's answer", async () => {
    const systems: string[] = [];
    const nova = fakeNova({
      ...ok,
      answer: (input) => {
        systems.push(input.system?.[0]?.text ?? "");
        return { text: "We booked a technician on November 10, 2026." };
      },
    });
    await play(nova.deps, [...toLandlordSide, "Why did it take until December 14 to fix?"]);
    expect(systems.length).toBeGreaterThan(0);
    expect(systems.every((s) => s.includes(CANADIAN_SPELLING))).toBe(true);
  });

  it("replaces an answer that judges the case with a safe one from the bank", async () => {
    const nova = fakeNova({ ...ok, answer: () => ({ text: "Honestly, you will lose this case." }) });
    const { steps } = await play(nova.deps, [...toLandlordSide, "Why did it take so long?"]);
    const i = steps.findIndex((s) => s.next?.turn === "question");
    expect(steps[i + 1].replies[0].text).toBe("I'd have to check our records for that. I don't have the details with me today.");
  });
});

describe("50 turns", () => {
  it("stays schema-valid when every first answer from Nova is broken and the retry works", async () => {
    let attempt = 0;
    const brokenFirst =
      (good: () => unknown) =>
      () => (attempt++ % 2 === 0 ? { nonsense: true } : good());
    const nova = fakeNova({
      judge: brokenFirst(() => ({ answered: "yes", missing: "none" })),
      positions: brokenFirst(() => ({ ids: ["t6.other.first_told"] })),
      answer: brokenFirst(() => ({ text: "We responded as soon as we could." })),
      screen: brokenFirst(() => ({ flag: "none" })),
      lineCheck: brokenFirst(() => ({ allow: true })),
    });
    let userTurns = 0;
    while (userTurns < 50) {
      const { steps, turns } = await play(nova.deps, Array.from({ length: 20 }, () => "On November 3, 2026, see Exhibit 1."));
      userTurns += turns.filter((t) => t.speaker === "user").length;
      for (const s of steps) {
        expect(s.roundDone || s.replies.length > 0).toBe(true);
        for (const r of s.replies) {
          expect(r.text).not.toMatch(/[{}]/);
          expect(r.text.split(/\s+/).length).toBeLessThanOrEqual(40);
        }
      }
    }
    expect(nova.logs.length).toBeGreaterThan(0);
    expect(nova.logs.every((l) => l.outcome === "ok" && l.attempts === 2)).toBe(true);
  });
});
