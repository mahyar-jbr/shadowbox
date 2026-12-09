// Tests for the self-tests' gates and the turns check, with a fake Nova.
import { describe, expect, it } from "vitest";
import type { ConverseFn } from "../../ai/src/index.ts";
import { isSelfTest, runSelfTest, sampleFacts } from "../src/selftest.ts";

describe("isSelfTest", () => {
  it("takes a direct invoke and refuses anything from the Function URL", () => {
    expect(isSelfTest({ selfTest: "turns", count: 3 })).toBe(true);
    expect(isSelfTest({ selfTest: "turns", requestContext: { http: { method: "POST" } } })).toBe(false);
    expect(isSelfTest({ selfTest: "drop-tables" })).toBe(false);
    expect(isSelfTest({ rawPath: "/health" })).toBe(false);
    expect(isSelfTest(null)).toBe(false);
  });
});

describe("runSelfTest", () => {
  it("runs only on the dev stack", async () => {
    expect(await runSelfTest({ selfTest: "turns" }, { appName: "shadowbox" })).toEqual({ ok: false, error: "Self-tests run only on the dev stack." });
  });

  it("reads files only from the app's own amplify.app address", async () => {
    const res = await runSelfTest({ selfTest: "reader", siteUrl: "https://example.com" }, { appName: "shadowbox-dev" });
    expect(res.ok).toBe(false);
  });

  it("plays turns of the sample case and counts Nova's calls", async () => {
    // A fake Bedrock that answers each kind of call the way Nova would.
    const converse: ConverseFn = async (input) => {
      const system = input.system?.[0]?.text ?? "";
      const answer = system.includes("You check one thing")
        ? { answered: "yes", missing: "none" }
        : system.includes("Pick the one or two positions")
          ? { ids: [] }
          : system.includes("You screen one message")
            ? { flag: "none" }
            : system.includes("You check one line")
              ? { allow: true }
              : { text: "We sent a technician as soon as we could." };
      return {
        output: { message: { role: "assistant", content: [{ toolUse: { toolUseId: "t", name: "answer", input: answer } }] } },
        usage: { inputTokens: 100, outputTokens: 10, totalTokens: 110 },
        stopReason: "tool_use",
        metrics: { latencyMs: 5 },
        $metadata: {},
      } as unknown as Awaited<ReturnType<ConverseFn>>;
    };
    const res = await runSelfTest({ selfTest: "turns", count: 3 }, { appName: "shadowbox-dev", converse });
    expect(res).toMatchObject({ ok: true, test: "turns", turns: 3, fallbacks: 0, errors: [] });
  });
});

describe("sampleFacts", () => {
  it("gives the hearing logic the sample case, with exhibit numbers and titles only", () => {
    const facts = sampleFacts();
    expect(facts.caseType).toBe("LTB_T6");
    expect(facts.exhibits).toHaveLength(6);
    expect(Object.keys(facts.exhibits[0]).sort()).toEqual(["date", "number", "title"]);
  });
});
