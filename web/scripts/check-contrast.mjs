// Checks every color pair we use against WCAG 2.2 AA.
// Text needs 4.5:1. Control edges, bars and focus rings need 3:1.
// Run: node web/scripts/check-contrast.mjs [path/to/tokens.css]   (exits 1 if any pair fails)

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const tokensPath = process.argv[2] ?? fileURLToPath(new URL("../src/styles/tokens.css", import.meta.url));
const css = readFileSync(tokensPath, "utf8");

const tokens = {};
for (const [, name, value] of css.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
  tokens[name] = value.trim();
}

/** A token's color, or a color written out: the few drawn surfaces with words on them aren't tokens. */
function resolve(name) {
  if (/^#[0-9a-f]{6}$/i.test(name)) return name;
  let value = tokens[name];
  if (value === undefined) throw new Error(`Unknown token --${name}`);
  const ref = value.match(/^var\(--([\w-]+)\)$/);
  if (ref) return resolve(ref[1]);
  if (!/^#[0-9a-f]{6}$/i.test(value)) throw new Error(`--${name} is not a 6-digit hex color: ${value}`);
  return value;
}

function luminance(hex) {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT = 4.5;
const NON_TEXT = 3;

// [foreground, background, minimum, where it's used]
const pairs = [
  ["ink", "desk", TEXT, "body text on the page"],
  ["ink", "paper", TEXT, "body text on cards and inputs"],
  ["ink", "shade", TEXT, "the other side's turns"],
  ["ink", "you-tint", TEXT, "text on your band"],
  ["ink", "help-tint", TEXT, "free legal help card"],
  ["ink", "alert-tint", TEXT, "error message body"],
  ["ink-soft", "desk", TEXT, "hints and meta lines on the page"],
  ["ink-soft", "paper", TEXT, "hints and meta lines on cards; a timeline row still to check, in pencil"],
  ["ink-soft", "sticker", TEXT, "a to-check day's exhibit on its outlined pin"],
  ["ink-soft", "shade", TEXT, "secondary text on shade, disabled buttons"],
  ["ink-soft", "you-tint", TEXT, "secondary text on your band"],
  ["on-highlight", "highlight", TEXT, "a date you said"],
  ["late", "late-tint", TEXT, "the timer once an answer runs over"],
  ["on-sticker", "sticker", TEXT, "an exhibit number"],
  ["on-action", "action", TEXT, "primary button label"],
  ["on-action", "action-hover", TEXT, "primary button label, hovered"],
  ["you", "desk", TEXT, "your words on the page"],
  ["you", "paper", TEXT, "your words on a card"],
  ["you", "you-tint", TEXT, "your words on your band"],
  ["on-you", "you", TEXT, "the Speaking label on your turn"],
  ["speaker-adjudicator", "paper", TEXT, "the adjudicator's name"],
  ["on-speaker-adjudicator", "speaker-adjudicator", TEXT, "the Speaking label, adjudicator"],
  ["speaker-other", "shade", TEXT, "the other side's name on its turn"],
  ["speaker-other", "paper", TEXT, "the other side's name on a card"],
  ["paper", "speaker-other", TEXT, "the Speaking label, other side"],
  ["help", "help-tint", TEXT, "help card title and links"],
  ["help", "paper", TEXT, "help links on white"],
  ["alert", "alert-tint", TEXT, "error title"],
  ["alert", "paper", TEXT, "field errors, Delete my case"],
  ["alert", "desk", TEXT, "error lines on the page"],
  ["on-cover", "cover", TEXT, "titles on the cover"],
  ["cover-soft", "cover", TEXT, "secondary text on the cover"],
  ["cover-soft", "cover-raise", TEXT, "the parts of the hearing still to come, on a cover"],
  ["ink", "on-cover", TEXT, "the current part of the hearing, on a cover"],
  ["paper", "ink", TEXT, "the adjudicator's placard in the hearing room; the current part of the hearing"],
  ["paper", "you", TEXT, "your placard in the hearing room"],
  ["you-on-cover", "cover", TEXT, "you on the cover"],
  // My cases' lit wall (#e9d4ba at its darkest corner) and a binder's light streak (#3b362f where it's brightest)
  // My cases' lit wall is also the evidence table, under the files
  ["ink", "#e9d4ba", TEXT, "the empty shelf's title on the wall; a file's title on the evidence table"],
  ["ink-soft", "#e9d4ba", TEXT, "the empty shelf's line on the wall; a file's kind and date on the evidence table"],
  ["#d6d6d2", "#3b362f", TEXT, "the practice line on a binder, in its light streak"],
  ["rule-strong", "desk", NON_TEXT, "input and checkbox edges on the page"],
  ["rule-strong", "paper", NON_TEXT, "input edges on a card"],
  ["ink-soft", "paper", NON_TEXT, "a to-check day's outline on the ribbon, and its pin's edge"],
  ["rule-strong", "shade", NON_TEXT, "edges on shade"],
  ["highlight-edge", "desk", NON_TEXT, "the highlighter's bottom edge"],
  ["sticker-edge", "desk", NON_TEXT, "the sticker's printed rule"],
  ["action", "desk", NON_TEXT, "a primary button on the page"],
  ["alert", "paper", NON_TEXT, "the Delete my case edge"],
  ["ink", "paper", NON_TEXT, "the crisis card's edge"],
  ["you", "desk", NON_TEXT, "the listening ring"],
  ["focus", "desk", NON_TEXT, "focus ring on the page"],
  ["focus", "paper", NON_TEXT, "focus ring on a card"],
  ["focus", "shade", NON_TEXT, "focus ring on shade"],
  ["focus", "you-tint", NON_TEXT, "focus ring on your band"],
  ["focus", "help-tint", NON_TEXT, "focus ring in the help card"],
  ["focus", "alert-tint", NON_TEXT, "focus ring in an error"],
  ["you-on-cover", "cover", NON_TEXT, "focus ring on the cover"],
  ["focus", "#e9d4ba", NON_TEXT, "focus ring on My cases' wall and on the evidence table"],
];

let failed = 0;
for (const [fg, bg, min, where] of pairs) {
  const ratio = contrast(resolve(fg), resolve(bg));
  const ok = ratio >= min;
  if (!ok) failed++;
  const name = (c) => (c.startsWith("#") ? c : `--${c}`);
  const line = `${ok ? "pass" : "FAIL"}  ${ratio.toFixed(2).padStart(5)} (needs ${min})  ${name(fg)} on ${name(bg)}: ${where}`;
  console.log(line);
}

console.log(failed ? `\n${failed} of ${pairs.length} pairs fail WCAG AA.` : `\nAll ${pairs.length} pairs pass WCAG AA.`);
process.exit(failed ? 1 : 0);
