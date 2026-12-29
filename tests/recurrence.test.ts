import { describe, expect, it } from "vitest";
import { addDays, daysBetween, generateOccurrenceDates, MAX_GENERATED_OCCURRENCES } from "../src/recurrence.js";
import { RecurrenceRule } from "../src/eventTypes.js";

describe("generateOccurrenceDates", () => {
  it("always includes the anchor date as the first entry", () => {
    const rule: RecurrenceRule = { frequency: "weekly", interval: 1, endType: "after_count", endCount: 1 };
    expect(generateOccurrenceDates("2026-01-05", rule)).toEqual(["2026-01-05"]);
  });

  it("generates weekly occurrences at the right interval", () => {
    const rule: RecurrenceRule = { frequency: "weekly", interval: 1, endType: "after_count", endCount: 4 };
    expect(generateOccurrenceDates("2026-01-05", rule)).toEqual(["2026-01-05", "2026-01-12", "2026-01-19", "2026-01-26"]);
  });

  it("generates daily occurrences, respecting a >1 interval", () => {
    const rule: RecurrenceRule = { frequency: "daily", interval: 2, endType: "after_count", endCount: 3 };
    expect(generateOccurrenceDates("2026-03-01", rule)).toEqual(["2026-03-01", "2026-03-03", "2026-03-05"]);
  });

  it("clamps a monthly occurrence to the shorter target month instead of rolling over", () => {
    const rule: RecurrenceRule = { frequency: "monthly", interval: 1, endType: "after_count", endCount: 3 };
    // Jan 31 -> Feb has no 31st (2026 is not a leap year) -> clamps to Feb 28 -> Mar 28 (not Mar 31 again).
    expect(generateOccurrenceDates("2026-01-31", rule)).toEqual(["2026-01-31", "2026-02-28", "2026-03-28"]);
  });

  it("clamps a yearly Feb 29 anchor to Feb 28 in a non-leap target year", () => {
    const rule: RecurrenceRule = { frequency: "yearly", interval: 1, endType: "after_count", endCount: 2 };
    // 2024 is a leap year; 2025 is not.
    expect(generateOccurrenceDates("2024-02-29", rule)).toEqual(["2024-02-29", "2025-02-28"]);
  });

  it("stops at the until_date end condition, excluding anything past it", () => {
    const rule: RecurrenceRule = { frequency: "weekly", interval: 1, endType: "until_date", endDate: "2026-01-20" };
    expect(generateOccurrenceDates("2026-01-05", rule)).toEqual(["2026-01-05", "2026-01-12", "2026-01-19"]);
  });

  it("caps a never-ending series at MAX_GENERATED_OCCURRENCES", () => {
    const rule: RecurrenceRule = { frequency: "daily", interval: 1, endType: "never" };
    const dates = generateOccurrenceDates("2026-01-01", rule);
    expect(dates).toHaveLength(MAX_GENERATED_OCCURRENCES);
  });

  it("caps an after_count series beyond the max at the max, not the requested count", () => {
    const rule: RecurrenceRule = { frequency: "daily", interval: 1, endType: "after_count", endCount: 500 };
    expect(generateOccurrenceDates("2026-01-01", rule)).toHaveLength(MAX_GENERATED_OCCURRENCES);
  });
});

describe("daysBetween / addDays", () => {
  it("computes the day delta between two dates", () => {
    expect(daysBetween("2026-01-01", "2026-01-03")).toBe(2);
    expect(daysBetween("2026-01-03", "2026-01-01")).toBe(-2);
    expect(daysBetween("2026-01-01", "2026-01-01")).toBe(0);
  });

  it("adds days, carrying across a month boundary", () => {
    expect(addDays("2026-01-30", 3)).toBe("2026-02-02");
    expect(addDays("2026-01-01", 0)).toBe("2026-01-01");
  });
});
