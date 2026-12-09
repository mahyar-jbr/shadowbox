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
