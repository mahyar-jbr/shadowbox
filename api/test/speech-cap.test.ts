// The voices' daily cap (SB-88, D105): a count per UTC day in the bucket, conditional writes, fail closed.
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { describe, expect, it } from "vitest";
import { createSpeechCap, SPEECH_DAILY_CHARS, speechDailyLimit, type SpeechCapLog } from "../src/speech-cap.ts";

const DAY = Date.parse("2026-12-11T15:00:00Z");
const KEY = "usage/speech/2026-12-11.json";

const s3Error = (name: string, status: number, message = "fixture") =>
  Object.assign(new Error(message), { name, $metadata: { httpStatusCode: status } });

/** A bucket with S3's conditional writes: If-None-Match "*" creates, If-Match needs the current ETag. */
function bucket(opts: { getFails?: Error; putFails?: Error; beforePut?: (store: Map<string, { body: string; etag: string }>) => void } = {}) {
  const store = new Map<string, { body: string; etag: string }>();
  const puts: PutObjectCommand["input"][] = [];
  let gets = 0;
  let version = 0;
  const write = (key: string, body: string) => store.set(key, { body, etag: `"v${++version}"` });
  const client = {
    async send(command: GetObjectCommand | PutObjectCommand) {
      if (command instanceof GetObjectCommand) {
        gets++;
        if (opts.getFails) throw opts.getFails;
        const found = store.get(command.input.Key!);
        if (!found) throw s3Error("NoSuchKey", 404);
        return { ETag: found.etag, Body: { transformToString: async () => found.body } };
      }
      opts.beforePut?.(store);
      if (opts.putFails) throw opts.putFails;
      const { Key, Body, IfMatch, IfNoneMatch } = command.input;
      const current = store.get(Key!);
      if ((IfNoneMatch === "*" && current) || (IfMatch !== undefined && current?.etag !== IfMatch)) {
        throw s3Error("PreconditionFailed", 412);
      }
      puts.push(command.input);
      write(Key!, String(Body));
      return {};
    },
  };
  const count = (key = KEY) => (store.has(key) ? JSON.parse(store.get(key)!.body) : null);
  return { client, store, puts, count, write, gets: () => gets };
}

function cap(fake: ReturnType<typeof bucket>, limit: number, time = () => DAY) {
  const logs: SpeechCapLog[] = [];
  const reserve = createSpeechCap({ bucket: "fixture-bucket", limit, client: fake.client, log: (e) => logs.push(e), now: time, pause: async () => {} });
  return { reserve, logs };
}

describe("the voices' daily cap", () => {
  it("is 14,000 characters a day in production and 2,000 anywhere else", () => {
    expect(SPEECH_DAILY_CHARS).toEqual({ production: 14_000, dev: 2_000 });
    expect(speechDailyLimit("shadowbox")).toBe(14_000);
    expect(speechDailyLimit("shadowbox-dev")).toBe(2_000);
    expect(speechDailyLimit(undefined)).toBe(2_000);
  });

  it("starts the day's count with the first line, outside every user's folder, holding only the date and the count", async () => {
    const fake = bucket();
    const { reserve } = cap(fake, SPEECH_DAILY_CHARS.production);
    expect(await reserve(120)).toBe(true);
    expect([...fake.store.keys()]).toEqual([KEY]);
    expect(fake.count()).toEqual({ date: "2026-12-11", characters: 120 });
    expect(fake.puts[0]).toMatchObject({ Bucket: "fixture-bucket", Key: KEY, IfNoneMatch: "*", ContentType: "application/json" });
    expect(fake.puts[0].IfMatch).toBeUndefined();
  });

  it("adds each later line, writing only over the count it read", async () => {
    const fake = bucket();
    const { reserve } = cap(fake, SPEECH_DAILY_CHARS.production);
    await reserve(120);
    expect(await reserve(80)).toBe(true);
    expect(fake.count()).toEqual({ date: "2026-12-11", characters: 200 });
    expect(fake.puts[1]).toMatchObject({ IfMatch: '"v1"' });
    expect(fake.puts[1].IfNoneMatch).toBeUndefined();
  });

  it("refuses a line that would pass the cap, logs it without text, and still takes one that fits exactly", async () => {
    const fake = bucket();
    const { reserve, logs } = cap(fake, 300);
    expect(await reserve(250)).toBe(true);
    expect(await reserve(60)).toBe(false);
    expect(fake.count().characters).toBe(250);
    expect(logs).toEqual([{ type: "tts_cap", date: "2026-12-11", characters: 250, limit: 300, wanted: 60, reason: "over" }]);
    expect(await reserve(50)).toBe(true);
    expect(fake.count().characters).toBe(300);
  });

  it("once full, refuses without reading the count again", async () => {
    const fake = bucket();
    const { reserve, logs } = cap(fake, 300);
    await reserve(300);
    const reads = fake.gets();
    expect(await reserve(1)).toBe(false);
    expect(fake.gets()).toBe(reads);
    expect(logs).toEqual([expect.objectContaining({ reason: "over", characters: 300, wanted: 1 })]);
  });

  it("reads again when another server wrote first, and counts both lines", async () => {
    let raced = false;
    const fake = bucket({
      beforePut: (store) => {
        if (raced) return;
        raced = true;
        // Another server counts its own line between this one's read and write.
        const now = JSON.parse(store.get(KEY)!.body).characters as number;
        fake.write(KEY, JSON.stringify({ date: "2026-12-11", characters: now + 150 }));
      },
    });
    fake.write(KEY, JSON.stringify({ date: "2026-12-11", characters: 100 }));
    const { reserve } = cap(fake, SPEECH_DAILY_CHARS.production);
    expect(await reserve(200)).toBe(true);
    expect(fake.count().characters).toBe(450);
  });

  it("never lets servers running at once spend past the cap", async () => {
    const fake = bucket();
    const servers = Array.from({ length: 12 }, () => cap(fake, 5_000));
    const answers = await Promise.all(servers.map(({ reserve }) => reserve(1_000)));
    const counted = fake.count().characters;
    expect(counted).toBeLessThanOrEqual(5_000);
    expect(counted).toBe(answers.filter(Boolean).length * 1_000);
    const refused = servers.flatMap(({ logs }) => logs);
    expect(refused).toHaveLength(answers.filter((ok) => !ok).length);
  });

  it("starts a new count each UTC day", async () => {
    const fake = bucket();
    let time = Date.parse("2026-12-11T23:59:59Z");
    const { reserve } = cap(fake, 300, () => time);
    expect(await reserve(300)).toBe(true);
    expect(await reserve(10)).toBe(false);
    time = Date.parse("2026-12-12T00:00:01Z");
    expect(await reserve(10)).toBe(true);
    expect(fake.count("usage/speech/2026-12-12.json")).toEqual({ date: "2026-12-12", characters: 10 });
    expect(fake.count().characters).toBe(300);
  });

  it("fails closed when the count can't be read or written, logging only the error's name", async () => {
    for (const fake of [bucket({ getFails: s3Error("AccessDenied", 403, "secret detail") }), bucket({ putFails: s3Error("SlowDown", 503, "secret detail") })]) {
      const { reserve, logs } = cap(fake, SPEECH_DAILY_CHARS.production);
      expect(await reserve(100)).toBe(false);
      expect(logs).toEqual([expect.objectContaining({ type: "tts_cap", reason: "error", wanted: 100, errorName: expect.stringMatching(/^(AccessDenied|SlowDown)$/) })]);
      expect(JSON.stringify(logs)).not.toContain("secret");
    }
  });

  it("fails closed on a count it can't make sense of", async () => {
    const fake = bucket();
    fake.write(KEY, "not a count");
    const { reserve, logs } = cap(fake, SPEECH_DAILY_CHARS.production);
    expect(await reserve(100)).toBe(false);
    expect(logs).toEqual([expect.objectContaining({ reason: "error", errorName: "UnreadableCount" })]);
    expect(fake.puts).toHaveLength(0);
  });

  it("gives up, closed, when other servers keep writing first", async () => {
    const fake = bucket({ beforePut: (store) => fake.write(KEY, store.get(KEY)?.body ?? JSON.stringify({ date: "2026-12-11", characters: 0 })) });
    const { reserve, logs } = cap(fake, SPEECH_DAILY_CHARS.production);
    expect(await reserve(100)).toBe(false);
    expect(logs).toEqual([expect.objectContaining({ reason: "error", errorName: "TooManyWriters" })]);
  });
});
