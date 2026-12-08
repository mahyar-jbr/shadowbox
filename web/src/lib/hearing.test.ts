/** Tests for the hearing helpers: marks on the person's own words, and timecodes. */
import { markParts, timecode } from "./hearing";

describe("markParts", () => {
  it("marks dates and exhibit numbers, and leaves the rest as said", () => {
    expect(markParts("The heat stopped on November 3, 2026. That's Exhibit 1, and on Dec 14 exhibit number two.")).toEqual([
      "The heat stopped on ",
      { date: "November 3, 2026" },
      ". That's ",
      { exhibit: "Exhibit 1" },
      ", and on ",
      { date: "Dec 14" },
      " ",
      { exhibit: "exhibit number two" },
      ".",
    ]);
  });

  it("leaves plain words alone", () => {
    expect(markParts("I'm Sam Rivera, the tenant.")).toEqual(["I'm Sam Rivera, the tenant."]);
    expect(markParts("May I ask a question?")).toEqual(["May I ask a question?"]);
  });
});

describe("timecode", () => {
  it("writes minutes and seconds like the record's margin", () => {
    expect(timecode(0)).toBe("0:00");
    expect(timecode(68.9)).toBe("1:08");
  });
});
