/** Tests for the cast's mouths: the loudness path and the letters path. */
import { LETTERS_MAX_MS, letterMarks, lettersMs, loudnessMouth, type Mouth } from "./mouth";

/** Runs a loudness envelope through the mouth at 60 frames a second; returns each change with its time. */
function follow(levels: number[], centroid: (i: number) => number = () => 1200) {
  const next = loudnessMouth();
  const changes: [number, Mouth][] = [];
  levels.forEach((rms, i) => {
    const t = 1000 + i * (1000 / 60);
    const m = next(t, rms, centroid(i));
    if (m) changes.push([t, m]);
  });
  return changes;
}

describe("loudnessMouth", () => {
  it("stays closed in silence", () => {
    expect(follow(Array(120).fill(0.001))).toEqual([]);
  });

  it("opens on a voice, goes wide at its loudest and closes in the gaps between syllables", () => {
    // Syllables: 180 ms of sound, 120 ms of near silence, louder on every third one
    const levels = Array.from({ length: 180 }, (_, i) => {
      const inSyllable = i % 18 < 11;
      return inSyllable ? (Math.floor(i / 18) % 3 === 0 ? 0.3 : 0.16) : 0.004;
    });
    const mouths = follow(levels).map(([, m]) => m);
    expect(mouths).toContain("open");
    expect(mouths).toContain("wide");
    expect(mouths).toContain("closed");
  });

  it("holds each mouth at least 90 ms, so it never flickers", () => {
    const levels = Array.from({ length: 300 }, (_, i) => (i % 3 === 0 ? 0.3 : 0.002)); // as jumpy as sound gets
    const times = follow(levels).map(([t]) => t);
    for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeGreaterThanOrEqual(90);
  });

  it("rounds the lips on the darkest vowels", () => {
    // Loud the whole time; every fifth beat the sound is much darker (a low centroid), like "o" or "u"
    const levels = Array.from({ length: 360 }, (_, i) => (i % 12 < 8 ? 0.3 : 0.003));
    const dark = (i: number) => (Math.floor(i / 12) % 5 === 4 ? 400 : 1500);
    expect(follow(levels, dark).map(([, m]) => m)).toContain("round");
  });
});

describe("letterMarks", () => {
  const line = "When did you first tell the landlord about the problem, and how?";

  it("moves at a calm pace and ends closed", () => {
    const marks = letterMarks(line);
    const ms = lettersMs(line);
    expect(line.length / (ms / 1000)).toBeGreaterThan(11);
    expect(line.length / (ms / 1000)).toBeLessThan(17);
    expect(marks.at(-1)).toEqual([ms, "closed"]);
    expect(marks.map(([, m]) => m)).toEqual(expect.arrayContaining(["open", "wide", "round", "closed"]));
  });

  it("never repeats a mouth back to back", () => {
    const marks = letterMarks(line);
    for (let i = 1; i < marks.length - 1; i++) expect(marks[i]![1]).not.toBe(marks[i - 1]![1]);
  });

  it("stops at 8 seconds for a long line", () => {
    const long = line.repeat(6);
    expect(lettersMs(long, LETTERS_MAX_MS)).toBe(LETTERS_MAX_MS);
    expect(letterMarks(long, LETTERS_MAX_MS).at(-1)).toEqual([LETTERS_MAX_MS, "closed"]);
  });
});
