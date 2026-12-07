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

function resolve(name) {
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
  ["ink", "paper", TEXT, "body text on the page"],
  ["ink", "surface", TEXT, "body text on cards"],
  ["ink", "adjudicator-tint", TEXT, "adjudicator caption"],
  ["ink", "other-side-tint", TEXT, "other side caption"],
  ["ink", "user-tint", TEXT, "your caption"],
  ["ink", "highlight", TEXT, "a highlighted date"],
  ["ink", "help-tint", TEXT, "free legal help card"],
  ["ink", "error-tint", TEXT, "error message body"],
  ["ink-muted", "paper", TEXT, "secondary text on the page"],
  ["ink-muted", "surface", TEXT, "secondary text on cards"],
  ["ink-muted", "adjudicator-tint", TEXT, "secondary text, adjudicator card"],
  ["ink-muted", "other-side-tint", TEXT, "secondary text, other side card"],
  ["ink-muted", "user-tint", TEXT, "secondary text, your card"],
  ["on-action", "action", TEXT, "button label"],
  ["on-action", "action-hover", TEXT, "button label, hovered"],
  ["action", "surface", TEXT, "links and outline buttons on cards"],
  ["action", "paper", TEXT, "links on the page"],
  ["user", "user-tint", TEXT, "the label You on your card"],
  ["adjudicator", "adjudicator-tint", TEXT, "the label Adjudicator"],
  ["adjudicator", "surface", TEXT, "adjudicator name on white"],
  ["other-side", "other-side-tint", TEXT, "the other side's label"],
  ["other-side", "surface", TEXT, "other side name on white"],
  ["on-exhibit", "exhibit", TEXT, "exhibit tab"],
  ["surface", "adjudicator", TEXT, "Speaking label, adjudicator"],
  ["surface", "other-side", TEXT, "Speaking label, other side"],
  ["surface", "user", TEXT, "Speaking label, you"],
  ["help", "help-tint", TEXT, "help card title"],
  ["help", "surface", TEXT, "help links on white"],
  ["crisis", "surface", TEXT, "crisis card links on white"],
  ["error", "error-tint", TEXT, "error title"],
  ["error", "surface", TEXT, "field error under an input"],
  ["error", "paper", TEXT, "voice problem line on the page"],
  ["on-action", "error", TEXT, "Delete my case now button"],
  ["on-action", "crisis", TEXT, "Delete my case now button, hovered"],
  ["error", "error-tint", TEXT, "Delete my case button, hovered"],
  ["line-strong", "surface", NON_TEXT, "input border on white"],
  ["line-strong", "paper", NON_TEXT, "input border on the page"],
  ["action", "paper", NON_TEXT, "filled button edge on the page"],
  ["adjudicator", "paper", NON_TEXT, "adjudicator bar"],
  ["other-side", "paper", NON_TEXT, "other side bar"],
  ["user", "paper", NON_TEXT, "your card bar"],
  ["focus", "surface", NON_TEXT, "focus ring on white"],
  ["focus", "paper", NON_TEXT, "focus ring on the page"],
  ["focus", "adjudicator-tint", NON_TEXT, "focus ring in an adjudicator card"],
  ["focus", "other-side-tint", NON_TEXT, "focus ring in an other side card"],
  ["focus", "user-tint", NON_TEXT, "focus ring in your card"],
  ["focus", "help-tint", NON_TEXT, "focus ring in the help card"],
];

let failed = 0;
for (const [fg, bg, min, where] of pairs) {
  const ratio = contrast(resolve(`color-${fg}`), resolve(`color-${bg}`));
  const ok = ratio >= min;
  if (!ok) failed++;
  const line = `${ok ? "pass" : "FAIL"}  ${ratio.toFixed(2).padStart(5)} (needs ${min})  --color-${fg} on --color-${bg}: ${where}`;
  console.log(line);
}

console.log(failed ? `\n${failed} of ${pairs.length} pairs fail WCAG AA.` : `\nAll ${pairs.length} pairs pass WCAG AA.`);
process.exit(failed ? 1 : 0);
