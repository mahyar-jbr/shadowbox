// Checks every color pair we use against WCAG 2.2 AA, in Day and in Night (SB-73).
// Text needs 4.5:1. Control edges, bars and focus rings need 3:1. A pair with a color written out
// (a drawn surface that isn't a token yet) is checked in Day only.
// Run: node web/scripts/check-contrast.mjs [path/to/tokens.css]   (exits 1 if any pair fails)

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const tokensPath = process.argv[2] ?? fileURLToPath(new URL("../src/styles/tokens.css", import.meta.url));
const css = readFileSync(tokensPath, "utf8");

/** Every --name: value; in some CSS. */
const read = (text) => Object.fromEntries([...text.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));
// Night is the [data-theme="dark"] block; everything else is Day. Night falls back to Day's values.
const nightBlock = css.match(/\[data-theme="dark"\]\s*\{([^}]*)\}/);
const themes = {
  day: read(nightBlock ? css.replace(nightBlock[0], "") : css),
};
if (nightBlock) themes.night = { ...themes.day, ...read(nightBlock[1]) };

/** A token's color in a theme, or a color written out: the few drawn surfaces with words on them aren't tokens. */
function resolve(name, tokens) {
  if (/^#[0-9a-f]{6}$/i.test(name)) return name;
  let value = tokens[name];
  if (value === undefined) throw new Error(`Unknown token --${name}`);
  const ref = value.match(/^var\(--([\w-]+)\)$/);
  if (ref) return resolve(ref[1], tokens);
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

// [foreground, background, minimum, where it's used, options]. Options: island (a Day island: both
// colors are Day's in both themes); dayInk (real paper at night: its words keep Day's ink, while the
// paper takes the theme's own shade); only ("day" or "night")
const pairs = [
  ["ink", "desk", TEXT, "body text on the page; the current part of the hearing, a tab of the page on a phone's cover"],
  ["ink", "paper", TEXT, "body text on cards and inputs"],
  ["ink", "shade", TEXT, "the other side's turns"],
  ["ink", "you-tint", TEXT, "text on your band"],
  ["ink", "help-tint", TEXT, "free legal help card"],
  ["ink", "alert-tint", TEXT, "error message body"],
  ["ink-soft", "desk", TEXT, "hints and meta lines on the page"],
  ["ink-soft", "paper", TEXT, "hints and meta lines on cards; a timeline row still to check, in pencil"],
  ["ink-soft", "sticker-bg", TEXT, "a to-check day's exhibit on its outlined pin", { dayInk: true }],
  ["ink-soft", "shade", TEXT, "secondary text on shade, disabled buttons"],
  ["ink-soft", "you-tint", TEXT, "secondary text on your band"],
  ["on-highlight", "highlight", TEXT, "a date you said"],
  ["late", "late-tint", TEXT, "the timer once an answer runs over"],
  ["on-sticker", "sticker-bg", TEXT, "an exhibit number on its sticker", { dayInk: true }],
  ["ink", "leaf-bg", TEXT, "the calendar leaf's day, the label in a binder's holder, and the words on a slip", { dayInk: true }],
  ["ink-soft", "leaf-bg", TEXT, "the leaf's weekday, and a slip's guess", { dayInk: true }],
  ["you", "leaf-bg", TEXT, "your words on the mic check's slip and on a quote's slip", { dayInk: true }],
  ["slip-hint", "leaf-bg", TEXT, "the mic check slip's hint, before you speak"],
  ["now-soft", "ink", TEXT, "the current part's line, on its ink pill"],
  ["ink-soft", "dn-track", TEXT, "Day or night: the choices not chosen, on the switch's track"],
  ["ink", "dn-chosen", TEXT, "Day or night: the chosen choice"],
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
  ["cover", "on-cover", TEXT, "the pressed Pause, on a cover"],
  ["paper", "ink", TEXT, "the adjudicator's placard in the hearing room; the current part of the hearing"],
  ["paper", "you", TEXT, "your placard in the hearing room"],
  ["you-on-cover", "cover", TEXT, "you on the cover"],
  // The lit wall at its darkest corner (wall-3), and a binder's light streak (#3b362f where it's brightest)
  // My cases' lit wall is also the evidence table, under the files
  ["ink", "wall-3", TEXT, "the empty shelf's title on the wall; a file's title on the evidence table"],
  ["on-wall-soft", "wall-3", TEXT, "the empty shelf's line on the lit wall"],
  ["ink-soft", "wall-3", TEXT, "a file's kind and date on the evidence table"],
  ["on-scene-soft", "#3b362f", TEXT, "the practice line on a binder, in its light streak"],
  ["rule-strong", "desk", NON_TEXT, "input and checkbox edges on the page"],
  ["rule-strong", "paper", NON_TEXT, "input edges on a card"],
  ["ink-soft", "paper", NON_TEXT, "a to-check day's outline on the ribbon, and its pin's edge"],
  ["rule-strong", "shade", NON_TEXT, "edges on shade"],
  ["highlight-edge", "desk", NON_TEXT, "the highlighter's bottom edge"],
  ["sticker-edge", "desk", NON_TEXT, "the sticker's printed rule", { only: "day" }],
  ["sticker-bg", "desk", NON_TEXT, "a sticker's paper against the page at night", { only: "night" }],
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
  ["focus", "wall-3", NON_TEXT, "focus ring on My cases' wall and on the evidence table"],
  ["ink-soft", "dn-chosen", NON_TEXT, "Day or night: the chosen choice's edge, inside"],
  ["ink-soft", "dn-track", NON_TEXT, "Day or night: the chosen choice's edge, against the track"],
  ["rule-strong", "dn-track", NON_TEXT, "Day or night: the track's edge"],
  ["focus", "dn-track", NON_TEXT, "focus ring on the switch's track"],
];

let failed = 0;
let checked = 0;
for (const [theme, tokens] of Object.entries(themes)) {
  for (const [fg, bg, min, where, options = {}] of pairs) {
    if (options.only && options.only !== theme) continue;
    // A color written out is a Day drawing; it becomes a token when its surface gets a Night value
    if (theme !== "day" && (fg.startsWith("#") || bg.startsWith("#"))) continue;
    checked++;
    const ink = options.island || options.dayInk ? themes.day : tokens;
    const paper = options.island ? themes.day : tokens;
    const ratio = contrast(resolve(fg, ink), resolve(bg, paper));
    const ok = ratio >= min;
    if (!ok) failed++;
    const name = (c) => (c.startsWith("#") ? c : `--${c}`);
    console.log(`${ok ? "pass" : "FAIL"}  ${theme.padEnd(5)} ${ratio.toFixed(2).padStart(5)} (needs ${min})  ${name(fg)} on ${name(bg)}: ${where}`);
  }
}

const which = Object.keys(themes).join(" and ");
console.log(failed ? `\n${failed} of ${checked} checks fail WCAG AA (${which}).` : `\nAll ${checked} checks pass WCAG AA (${pairs.length} pairs, ${which}).`);
process.exit(failed ? 1 : 0);
