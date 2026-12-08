// Canadian spelling (D76): every line the AI module says, from the guard's copy to the question bank.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// US spellings with a Canadian form. "practice" is fine as a noun; the verb is "practise".
const US =
  /\b(practicing|practiced|colou?red|colors?|favors?|favorite|behaviors?|centers?|centered|honors?|labors?|neighbors?|molds?|moldy|odors?|defense|offense|traveled|traveling|canceled|canceling|labeled|labeling|catalog|gray)\b/gi;

const folders = [new URL("../src/", import.meta.url), new URL("../bank/", import.meta.url)];
const files = folders.flatMap((dir) =>
  readdirSync(dir)
    .filter((name) => /\.(ts|json)$/.test(name))
    .map((name) => new URL(name, dir)),
);

describe("Canadian spelling", () => {
  it("finds the files to check", () => {
    expect(files.length).toBeGreaterThan(5);
  });

  it.each(files.map((url) => [url.pathname.split("/ai/")[1], url] as const))("%s has no US spellings", (_name, url) => {
    const hits = readFileSync(url, "utf8").match(US) ?? [];
    expect(hits).toEqual([]);
  });
});
