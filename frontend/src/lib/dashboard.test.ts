import { describe, expect, it } from "vitest";
import { ammanToday, minusDays, num, rangeFor } from "./dashboard";

describe("ammanToday", () => {
  it("uses Amman's calendar day, not UTC", () => {
    // 22:30 UTC on 4 Dec is already 01:30 on 5 Dec in Amman (UTC+3)
    expect(ammanToday(new Date("2026-12-04T22:30:00Z"))).toBe("2026-12-05");
    expect(ammanToday(new Date("2026-12-04T20:30:00Z"))).toBe("2026-12-04");
  });
});

describe("minusDays", () => {
  it("crosses month and year ends", () => {
    expect(minusDays("2026-03-01", 1)).toBe("2026-02-28");
    expect(minusDays("2026-01-01", 1)).toBe("2025-12-31");
    expect(minusDays("2028-03-01", 1)).toBe("2028-02-29");
  });
});

describe("rangeFor", () => {
  const today = "2026-12-05";
  it("covers today, 7 and 30 days with both ends included", () => {
    expect(rangeFor("today", "", "", today)).toEqual([today, today]);
    expect(rangeFor("month", "", "", "2026-12-05")).toEqual(["2026-12-01", "2026-12-05"]);
    expect(rangeFor("7", "", "", today)).toEqual(["2026-11-29", today]);
    expect(rangeFor("30", "", "", today)).toEqual(["2026-11-06", today]);
  });
  it("uses custom dates only when they are in order", () => {
    expect(rangeFor("custom", "2026-01-01", "2026-01-31", today)).toEqual(["2026-01-01", "2026-01-31"]);
    expect(rangeFor("custom", "2026-02-01", "2026-01-31", today)).toBeNull();
    expect(rangeFor("custom", "", "2026-01-31", today)).toBeNull();
  });
});

describe("num", () => {
  it("groups thousands and shows decimals only when needed", () => {
    expect(num(4870)).toBe("4,870");
    expect(num(57.75)).toBe("57.75");
    expect(num(12.5)).toBe("12.50");
  });
  it("puts a left-to-right mark and a real minus on negatives so RTL text shows −90.75", () => {
    expect(num(-90.75)).toBe("‎−90.75");
  });
});
