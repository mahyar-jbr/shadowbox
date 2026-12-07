/**
 * Calendar days ("2026-11-03") are days, not moments. `new Date("2026-11-03")`
 * means midnight UTC, which is still November 2 in Toronto. These helpers never
 * let a time zone near a calendar day.
 */

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True for a real calendar day in YYYY-MM-DD form. */
export function isDay(value: string): boolean {
  const match = DAY.exec(value);
  if (!match) return false;
  const [, y, m, d] = match.map(Number) as [number, number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

function utcDate(day: string): Date {
  if (!isDay(day)) throw new Error(`Not a calendar day: ${day}`);
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d));
}

const longFormat = new Intl.DateTimeFormat("en-CA", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

/** "2026-11-03" becomes "November 3, 2026", whatever the device's time zone. */
export function formatDay(day: string): string {
  return longFormat.format(utcDate(day));
}

/** Oldest first. YYYY-MM-DD sorts correctly as text; ties keep their order. */
export function byDay<T extends { date: string }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** Today's calendar day in Toronto, for hearing dates and delete dates. */
export function todayInToronto(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
