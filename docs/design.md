# Design basics

The look of Shadowbox in one page. The tokens live in [web/src/styles/tokens.css](../web/src/styles/tokens.css); every screen uses them instead of raw values. To see them in use, serve the repo folder locally (for example `python3 -m http.server`) and open `docs/design-preview.html`.

## What guides it

- **Calm, not alarming.** People open this the week before a hearing. Quiet colors, plenty of space, one column on a phone.
- **Numbers you can't misread.** Dates and exhibit numbers are what the Clarity score counts, so the typeface was picked for clear numerals.
- **The two things Clarity counts get their own marks.** A highlighter stroke for dates, a tab like an exhibit sticker for exhibit numbers.
- **No side looks right or wrong.** The adjudicator and the other side get neutral colors: no red for the landlord's side, no green for anyone.
- **Never color alone.** Speakers also differ by label, bar shape and side of the screen.

## Color

Every pair we use for text or controls passes WCAG 2.2 AA (4.5:1 for text, 3:1 for control edges, bars and focus rings). Check with:

```bash
node web/scripts/check-contrast.mjs
```

It lists each pair and its ratio, and exits with an error if any pair fails. Add a pair there whenever a new color combination appears on a screen.

| Token | Hex | Used for |
|---|---|---|
| `--color-ink` | `#18212c` | Body text, exhibit tabs |
| `--color-ink-muted` | `#4a5563` | Secondary text (still 4.5:1 on every surface) |
| `--color-paper` | `#f5f6f8` | Page background |
| `--color-surface` | `#ffffff` | Cards, inputs |
| `--color-action` | `#b23c15` | Buttons, links, your own turns |
| `--color-adjudicator` | `#234a78` | Bench blue: the adjudicator |
| `--color-other-side` | `#713f6c` | Plum: the other side |
| `--color-highlight` | `#ffe27a` | Behind dates you said |
| `--color-help` | `#0d6457` | Free legal help card |
| `--color-crisis` | `#9b1c1c` | Crisis card (9-8-8 and 9-1-1) |
| `--color-error` | `#b42318` | Errors |
| `--color-focus` | `#1f5fd1` | The keyboard focus ring |

Each speaker and message color has a light tint for card backgrounds. There's no dark theme yet; the tokens can be overridden for one later.

## Type

**Atkinson Hyperlegible Next**, one family for everything. The Braille Institute designed it for readers with low vision, and it keeps 0 and O, and 1, l and I, clearly apart. Its zero has a slash on purpose. The app self-hosts it from npm (`@fontsource-variable/atkinson-hyperlegible-next`, SIL Open Font License), so no font service sees who visits. The preview page loads it from a CDN only because it isn't a built app.

| Token | Size | Used for |
|---|---|---|
| `--text-3xl` | 36 px | Landing title |
| `--text-2xl` | 30 px | Page titles |
| `--text-xl` | 24 px | Section titles |
| `--text-lg` | 21 px | Card titles |
| `--text-md` | 18 px | Body text and captions |
| `--text-base` | 16 px | Labels, buttons, inputs (never smaller, so iPhones don't zoom) |
| `--text-sm` | 14 px | Footer and small notes only |

Body line height is 1.55 and lines stop at about 62 characters. Timers, dates and exhibit numbers use fixed-width figures, so they don't jump as they change.

## Space and shape

- Spacing steps on a 4 px grid, from `--space-1` (4 px) to `--space-8` (64 px).
- Everything you tap is at least 48 px tall (`--tap-min`).
- One column, at most 40rem wide, left-aligned.
- Corners grow with the size of the thing: 4 px for tabs, 8 px for buttons and inputs, 14 px for cards.
- Only the bottom answer bar casts a shadow.

## Speakers

| Speaker | Card | Label |
|---|---|---|
| Adjudicator | Bench blue tint, solid bar on the left | "Adjudicator", the first time with "the Board member who decides" |
| Other side | Plum tint, double bar on the left | "Landlord's representative" |
| You | Orange tint, bar on the right, set in from the left | "You" |

The reply being read aloud gets a filled **Speaking** label in the speaker's color. Classes: `.turn`, `.turn--adjudicator`, `.turn--other-side`, `.turn--user` and `.turn__status` in [speakers.css](../web/src/styles/speakers.css).

## Marks and messages

- `.date-mark`: a highlighter stroke behind a date the user said.
- `.exhibit-tab`: "Exhibit 3" on a dark tab, like the sticker on a real exhibit.
- `.notice`: the free legal help card. `.notice--crisis`: white with a heavy top bar, so it never looks like an error. `.notice--error`: what went wrong and how to fix it.

## Motion

Motion only shows what changed after the user acts. With "reduce motion" turned on in the device settings, every duration becomes 0.

## Not yet

- Clarity score card visuals (Phase 2)
- Icons
- A dark theme
