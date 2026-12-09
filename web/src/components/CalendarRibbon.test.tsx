import type { TimelineEvent } from "../../../api/contract";
import { ribbonDayWidth, ribbonMonths } from "./CalendarRibbon";

const ev = (date: string, exhibitNumber?: number, approved = true): TimelineEvent => ({ id: date, date, what: "x", exhibitNumber, source: "ai", approved });
const sample = [ev("2026-11-03", 1), ev("2026-11-10", 2), ev("2026-11-12", 3), ev("2026-11-17", 4), ev("2026-11-24", 5), ev("2026-12-02", 6), ev("2026-12-14")];

it("lays out every day from the first event's month to the day after the last, December included", () => {
  const months = ribbonMonths(sample);
  expect(months.map((m) => m.name)).toEqual(["November 2026", "December 2026"]);
  expect(months[0]!.days).toHaveLength(30);
  expect(months[1]!.days.at(-1)!.date).toBe("2026-12-15");
  const pinned = months.flatMap((m) => m.days).filter((d) => d.event?.exhibit !== undefined);
  expect(pinned.map((d) => d.event!.exhibit)).toEqual([1, 2, 3, 4, 5, 6]);
  // Heights take turns, so Nov 10 and Nov 12 never collide
  expect(pinned.map((d) => d.event!.height)).toEqual([0, 1, 2, 0, 1, 2]);
  const dec14 = months[1]!.days.find((d) => d.date === "2026-12-14")!;
  expect(dec14.event).toBeTruthy(); // an event with no exhibit is inked without a pin
  expect(dec14.event!.exhibit).toBeUndefined();
  expect(months[0]!.days.find((d) => d.date === "2026-11-02")!.inSpan).toBe(false);
  expect(months[1]!.days.find((d) => d.date === "2026-12-14")!.inSpan).toBe(true);
  expect(months[1]!.days.find((d) => d.date === "2026-12-15")!.inSpan).toBe(false);
});

it("uses only the events the person checked", () => {
  expect(ribbonMonths(sample.map((e) => ({ ...e, approved: false })))).toEqual([]);
  const months = ribbonMonths([ev("2026-11-03", 1), ev("2026-12-02", 6, false)]);
  expect(months.map((m) => m.name)).toEqual(["November 2026"]);
});

it("fits the days to the ribbon's own width, and stacks months when narrow", () => {
  const months = ribbonMonths(sample);
  const laptop = ribbonDayWidth(640, months, true);
  expect(laptop).toBeGreaterThanOrEqual(5);
  // 45 days, each with a 1px gap, plus the fixed parts, fit in 640px
  expect(45 * (laptop + 1) + 38 + 2 * 8 + 38 + 66).toBeLessThanOrEqual(640);
  expect(ribbonDayWidth(358, months, true)).toBe(9); // a phone: one month a row, 31 days fit
  expect(ribbonDayWidth(4000, months, true)).toBe(24); // never wider than a day should be
});

it("keeps a short last month as wide as its name, so the row still fits", () => {
  const months = ribbonMonths([ev("2026-11-03", 1), ev("2026-12-02", 6)]); // December is 3 days
  expect(months[1]!.days).toHaveLength(3);
  const day = ribbonDayWidth(681, months, true);
  const row = 30 * (day + 1) + Math.max(3 * (day + 1), "December 2026".length * 8);
  expect(38 + 2 * 8 + 38 + 66 + row).toBeLessThanOrEqual(681);
});

const numbered = (m: { days: { day: number; label: boolean }[] }) => m.days.filter((d) => d.label).map((d) => d.day);

it("stacks whole months through the hearing's month, which ends on the hearing day with its leaf", () => {
  const months = ribbonMonths(sample, { stacked: true, hearingDate: "2027-01-20" });
  expect(months.map((m) => [m.name, m.days.length, m.leaf])).toEqual([
    ["November 2026", 30, false],
    ["December 2026", 31, false],
    ["January 2027", 20, true],
  ]);
  const jan20 = months[2]!.days.at(-1)!;
  expect([jan20.date, jan20.hearing, jan20.inSpan]).toEqual(["2027-01-20", true, false]);
  // Every event's day and the hearing's, and a day a week unless one of those is close by
  expect(months.map(numbered)).toEqual([
    [3, 10, 12, 17, 24, 29],
    [2, 8, 14, 22, 29, 31],
    [1, 8, 15, 20],
  ]);
  // Each row is as tall as its own pins: three heights in November and December, none in January
  expect(months.map((m) => m.pins)).toEqual([3, 3, 0]);
});

it("runs the last month to its end when the hearing is further off, so no row stops short", () => {
  const months = ribbonMonths([ev("2026-11-03", 1), ev("2026-12-02", 6)], { stacked: true, hearingDate: "2027-04-20" });
  expect(months.map((m) => m.name)).toEqual(["November 2026", "December 2026"]);
  expect(months[1]!.days).toHaveLength(31);
  expect(months.some((m) => m.leaf)).toBe(false); // the leaf sits after the break instead
  expect(months[1]!.days.find((d) => d.date === "2026-12-03")!.inSpan).toBe(false);
  // A weekly number gives way to an event close by, and a month's last day to the 29th beside it
  const spaced = ribbonMonths([ev("2026-11-03", 1), ev("2026-12-20", 2)], { stacked: true });
  expect(spaced.map(numbered)).toEqual([
    [3, 8, 15, 22, 29],
    [1, 8, 15, 20, 29, 31],
  ]);
  // An event on a month's last day doesn't start a row with only the 1st in it
  expect(ribbonMonths([ev("2026-11-03", 1), ev("2026-11-30", 2)], { stacked: true }).map((m) => m.name)).toEqual(["November 2026"]);
  // In one row, only events and each month's 1st carry a number
  expect(numbered(ribbonMonths(sample)[0]!)).toEqual([1, 3, 10, 12, 17, 24]);
});

it("fits the longest stacked row, with the leaf on the hearing's row", () => {
  const months = ribbonMonths(sample, { stacked: true, hearingDate: "2027-01-20" });
  const day = ribbonDayWidth(358, months, true);
  expect(day).toBe(9);
  for (const m of months) expect(46 + m.days.length * (day + 1) + (m.leaf ? 62 : 0)).toBeLessThanOrEqual(358);
  // A hearing late in the month leaves less room for its row's days
  const late = ribbonMonths([ev("2026-11-03", 1), ev("2026-12-02", 6)], { stacked: true, hearingDate: "2026-12-30" });
  expect(late.at(-1)!.leaf).toBe(true);
  expect(ribbonDayWidth(358, late, true)).toBe(7);
});
