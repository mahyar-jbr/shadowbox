/** Tests that calendar days never shift with the device's time zone. */
import { byDay, formatDay, isDay, todayInToronto } from "./dates";

const originalTz = process.env.TZ;
afterEach(() => {
  process.env.TZ = originalTz;
});

describe("formatDay", () => {
  it.each(["America/Toronto", "America/Vancouver", "Pacific/Auckland", "UTC"])("shows the same day in %s", (tz) => {
    process.env.TZ = tz;
    expect(formatDay("2026-11-03")).toBe("November 3, 2026");
    expect(formatDay("2027-01-01")).toBe("January 1, 2027");
  });

  it("refuses anything that isn't a real day", () => {
    expect(() => formatDay("2026-02-30")).toThrow();
    expect(() => formatDay("Nov 3")).toThrow();
  });
});

describe("isDay", () => {
  it("accepts real days and leap days only", () => {
    expect(isDay("2028-02-29")).toBe(true);
    expect(isDay("2026-02-29")).toBe(false);
    expect(isDay("2026-13-01")).toBe(false);
    expect(isDay("2026-1-3")).toBe(false);
  });
});

describe("byDay", () => {
  it("puts the oldest first and keeps ties in order", () => {
    const sorted = byDay([
      { date: "2026-12-02", what: "c" },
      { date: "2026-11-03", what: "a" },
      { date: "2026-11-03", what: "b" },
    ]);
    expect(sorted.map((e) => e.what)).toEqual(["a", "b", "c"]);
  });
});

describe("todayInToronto", () => {
  it("is still yesterday in Toronto just after midnight UTC", () => {
    expect(todayInToronto(new Date("2026-11-04T03:30:00Z"))).toBe("2026-11-03");
    expect(todayInToronto(new Date("2026-11-04T05:30:00Z"))).toBe("2026-11-04");
  });
});
