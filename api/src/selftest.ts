// Live checks that run inside the dev API Lambda, against the fictional sample case.
// They start only from a direct invoke (`aws lambda invoke`, which needs IAM: the public
// Function URL can't reach them) and only on the dev stack, so nothing here serves users
// (D78). They prove the AI module works from the Lambda's own role and network:
//
//   {"selfTest":"image","siteUrl":"https://preview-6yth--shadowbox-dev.amplify.app"}
//       one real Nova 2 Lite call with an image, through the us. profile (SB-14)
//   {"selfTest":"reader","siteUrl":"..."}
//       the six sample files read and checked against the seed, each in under 10 s (SB-15)
//   {"selfTest":"turns","count":20}
//       turns through the hearing logic and Nova: timing and schema validity (SB-17)
//
// Results are counts, timings and dates only; every Nova call also logs its own line.
import type { CaseFacts, ReadEvidenceInput, RoundState, SampleSeed, Turn, UploadType } from "../contract.ts";
import seedJson from "../../sample/seed.json" with { type: "json" };
import { bedrockConverse, consoleLogger, createNovaAi, type AiCallLog, type ConverseFn } from "../../ai/src/index.ts";

export type SelfTestEvent = { selfTest: "image" | "reader" | "turns"; siteUrl?: string; count?: number };

/** A direct invoke asking for a self-test. Function URL events always carry requestContext. */
export function isSelfTest(event: unknown): event is SelfTestEvent {
  return (
    typeof event === "object" &&
    event !== null &&
    "selfTest" in event &&
    !("requestContext" in event) &&
    ["image", "reader", "turns"].includes(String((event as { selfTest: unknown }).selfTest))
  );
}

const seed = seedJson as unknown as SampleSeed;
const TYPES: Record<string, UploadType> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", pdf: "application/pdf" };

/** The sample case as the hearing logic sees it. */
export function sampleFacts(): CaseFacts {
  return {
    caseType: seed.case.type,
    title: seed.case.title,
    hearingDate: seed.case.hearingDate,
    details: seed.case.details,
    events: seed.events.map((e) => ({ date: e.date, what: e.what, exhibitNumber: e.exhibitNumber })),
    exhibits: seed.exhibits.map((x) => ({ number: x.number, title: x.title, date: x.date })),
  };
}

/** Typed tenant answers for the turns check: plain statements that name dates and exhibits. */
const ANSWERS = [
  "My name is Sam Rivera, and I'm the tenant.",
  "The heat stopped on November 3, 2026. I texted the property manager that night. That's exhibit 1.",
  "I followed up on November 10, 2026 by email, which is exhibit 2.",
  "The hydro bill in exhibit 3 shows we used much more electricity for space heaters.",
  "The heat was fixed on December 14, 2026, six weeks after I first reported it.",
  "I'm asking for a rent abatement for the weeks without heat.",
];
const QUESTION = "Why did it take until December 14 to fix the heat?";

function percentile(values: number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ?? 0;
}

function summarize(logs: AiCallLog[]) {
  return {
    novaCalls: logs.length,
    retried: logs.filter((l) => l.attempts > 1).length,
    fallbacks: logs.filter((l) => l.outcome === "fallback").length,
    errors: [...new Set(logs.map((l) => l.errorName).filter(Boolean))],
    inputTokens: logs.reduce((n, l) => n + l.inputTokens, 0),
    outputTokens: logs.reduce((n, l) => n + l.outputTokens, 0),
  };
}

/** Runs one self-test. Refuses outside the dev stack. */
export async function runSelfTest(
  event: SelfTestEvent,
  env: { appName?: string; converse?: ConverseFn } = { appName: process.env.APP_NAME },
) {
  if (env.appName !== "shadowbox-dev") return { ok: false, error: "Self-tests run only on the dev stack." };
  const logs: AiCallLog[] = [];
  const log = (entry: AiCallLog) => {
    logs.push(entry);
    consoleLogger(entry);
  };
  const converse = env.converse ?? bedrockConverse();

  if (event.selfTest === "turns") {
    const ai = createNovaAi({ converse, log });
    const facts = sampleFacts();
    const count = Math.min(Math.max(event.count ?? 20, 1), 60);
    const times: number[] = [];
    let turns: Turn[] = [];
    const save = (replies: { speaker: Turn["speaker"]; text: string; questionId?: string }[]) => {
      for (const r of replies) turns.push({ seq: turns.length + 1, ...r });
    };
    let step = await ai.openRound(facts);
    save(step.replies);
    let rounds = 1;
    for (let i = 0; i < count; i++) {
      if (step.roundDone) {
        turns = [];
        step = await ai.openRound(facts);
        save(step.replies);
        rounds++;
      }
      const text = step.next?.turn === "question" ? QUESTION : ANSWERS[i % ANSWERS.length];
      const round: RoundState = { phase: step.phase, turns: [...turns] };
      const started = Date.now();
      step = await ai.turn(facts, round, text);
      times.push(Date.now() - started);
      turns.push({ seq: turns.length + 1, speaker: "user", text });
      save(step.replies);
    }
    return {
      ok: true,
      test: "turns",
      turns: times.length,
      rounds,
      medianMs: percentile(times, 50),
      p95Ms: percentile(times, 95),
      maxMs: Math.max(...times),
      ...summarize(logs),
    };
  }

  const site = event.siteUrl ?? "";
  if (!/^https:\/\/[a-z0-9.-]+\.amplify\.app$/.test(site)) return { ok: false, error: "siteUrl must be the app's https://….amplify.app address." };
  const getFile = async (key: string) => {
    const res = await fetch(`${site}${key}`, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`fetch ${key}: ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  };
  const ai = createNovaAi({ converse, log, getFile });
  const exhibits = event.selfTest === "image" ? seed.exhibits.filter((x) => x.file.endsWith(".jpg")).slice(0, 1) : seed.exhibits;

  const results: { exhibit: number; seconds: number; events?: number; textChars?: number; problems: string[] }[] = [];
  for (const ex of exhibits) {
    const input: ReadEvidenceInput = {
      caseType: seed.case.type,
      exhibitNumber: ex.number,
      file: { s3Key: ex.file, contentType: TYPES[ex.file.split(".").pop() ?? ""], fileName: `exhibit-${ex.number}` },
    };
    const started = Date.now();
    let out;
    try {
      out = await ai.readEvidence(input);
    } catch (err) {
      const name = err instanceof Error ? err.name : "unknown";
      results.push({ exhibit: ex.number, seconds: Math.round((Date.now() - started) / 100) / 10, problems: [`read failed (${name})`] });
      continue;
    }
    const seconds = Math.round((Date.now() - started) / 100) / 10;
    const problems: string[] = [];
    if (seconds >= 10) problems.push(`took ${seconds} s`);
    if (ex.date && out.date !== ex.date) problems.push(`date ${out.date ?? "none"} instead of ${ex.date}`);
    for (const e of seed.events.filter((e) => e.exhibitNumber === ex.number))
      if (!out.events.some((o) => o.date === e.date)) problems.push(`missed the event on ${e.date}`);
    if (ex.maskedText.includes("[hidden]") && !out.maskedText.includes("[hidden]")) problems.push("didn't hide the account number");
    results.push({ exhibit: ex.number, seconds, events: out.events.length, textChars: out.maskedText.length, problems });
  }
  return {
    ok: results.every((r) => r.problems.length === 0) && !logs.some((l) => l.outcome === "fallback"),
    test: event.selfTest,
    results,
    ...summarize(logs),
  };
}
