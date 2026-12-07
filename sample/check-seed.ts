// Checks sample/seed.json against the contract's SampleSeed shape and our limits.
// Run from the repo root: node sample/check-seed.ts (Node 22.18 or later runs TypeScript).
import { readFileSync } from "node:fs";
import { LIMITS, type SampleSeed } from "../api/contract.ts";

const seed: SampleSeed = JSON.parse(
  readFileSync(new URL("./seed.json", import.meta.url), "utf8"),
);

const problems: string[] = [];
const fail = (msg: string) => problems.push(msg);

const isDate = (s: unknown) =>
  typeof s === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) &&
  new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
const words = (s: string) => s.trim().split(/\s+/).length;

// Case
if (seed.version !== 1) fail("version must be 1");
if (seed.case.type !== "LTB_T6" && seed.case.type !== "SMALL_CLAIMS") fail("case.type is not a CaseType");
if (!seed.case.title.trim()) fail("case.title is empty");
if (!isDate(seed.case.hearingDate)) fail("case.hearingDate is not YYYY-MM-DD");

// Exhibits: numbered 1, 2, 3 ... with a static file for each
seed.exhibits.forEach((ex, i) => {
  const at = `exhibit ${ex.number}`;
  if (ex.number !== i + 1) fail(`${at}: exhibits must be numbered 1, 2, 3 ... in order`);
  if (!ex.title.trim()) fail(`${at}: title is empty`);
  if (ex.date !== undefined && !isDate(ex.date)) fail(`${at}: date is not YYYY-MM-DD`);
  if (!new RegExp(`^/sample/exhibit-${ex.number}\\.(png|jpg|webp|pdf)$`).test(ex.file))
    fail(`${at}: file must be /sample/exhibit-${ex.number}.png, .jpg, .webp or .pdf`);
  if (words(ex.summary) >= 40) fail(`${at}: summary must be under 40 words`);
  if (ex.maskedText.length > LIMITS.maxStoredTextChars)
    fail(`${at}: maskedText is over ${LIMITS.maxStoredTextChars} characters`);
  // Anything that looks like a SIN, card or account number must already be [hidden].
  if (/\d[\d -]{7,}\d/.test(ex.maskedText.replace(/\d{1,2}:\d{2}/g, "")))
    fail(`${at}: maskedText has a long number that should be [hidden]`);
});

// Events: dated, short, in order, pointing at real exhibits
const numbers = new Set(seed.exhibits.map((ex) => ex.number));
seed.events.forEach((ev, i) => {
  const at = `event ${i + 1} (${ev.date})`;
  if (!isDate(ev.date)) fail(`${at}: date is not YYYY-MM-DD`);
  if (words(ev.what) >= 25) fail(`${at}: must be under 25 words`);
  if (ev.exhibitNumber !== undefined && !numbers.has(ev.exhibitNumber))
    fail(`${at}: exhibit ${ev.exhibitNumber} doesn't exist`);
  if (i > 0 && ev.date < seed.events[i - 1].date) fail(`${at}: events must be in date order`);
  if ("approved" in ev) fail(`${at}: the seed has no approved flag; guest copies start unapproved`);
});

// House style
const text = JSON.stringify(seed);
if (text.includes("\u2014")) fail("no em dashes");

if (problems.length) {
  console.error(`sample/seed.json: ${problems.length} problem(s)\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log(
  `sample/seed.json is OK: ${seed.exhibits.length} exhibits, ${seed.events.length} events.`,
);
