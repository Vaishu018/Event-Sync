import { beforeEach, describe, expect, it } from "vitest";
import {
  birthdayMatchKeysForDate,
  daysUntilNextBirthday,
  formatBirthdayDisplay,
  getEmployeesWithBirthdayToday,
  isLeapYear,
  listDistinctTimezones,
  localDateString,
} from "../src/birthdayDetection.js";
import { InMemoryEmployeeRepository } from "../src/inMemoryRepository.js";

describe("isLeapYear", () => {
  it("identifies standard leap years", () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(isLeapYear(2028)).toBe(true);
  });

  it("identifies non-leap years", () => {
    expect(isLeapYear(2025)).toBe(false);
    expect(isLeapYear(2026)).toBe(false);
  });

  it("handles the century/400-year exception correctly", () => {
    expect(isLeapYear(1900)).toBe(false); // divisible by 100 but not 400
    expect(isLeapYear(2000)).toBe(true); // divisible by 400
  });
});

describe("localDateString", () => {
  it("resolves the same instant to different calendar dates across the international date line", () => {
    const instant = new Date("2026-01-01T04:30:00Z");
    expect(localDateString(instant, "America/New_York")).toBe("2025-12-31");
    expect(localDateString(instant, "Asia/Tokyo")).toBe("2026-01-01");
  });
});

describe("birthdayMatchKeysForDate", () => {
  it("returns a single key for an ordinary date", () => {
    expect(birthdayMatchKeysForDate("2026-07-22")).toEqual([{ month: 7, day: 22 }]);
  });

  it("adds the Feb 29 fallback key when Feb 28 falls in a non-leap year", () => {
    expect(birthdayMatchKeysForDate("2026-02-28")).toEqual([
      { month: 2, day: 28 },
      { month: 2, day: 29 },
    ]);
  });

  it("does not add the fallback key when Feb 28 falls in a leap year (Feb 29 exists that year)", () => {
    expect(birthdayMatchKeysForDate("2028-02-28")).toEqual([{ month: 2, day: 28 }]);
  });

  it("does not add the fallback key for any other date", () => {
    expect(birthdayMatchKeysForDate("2026-03-01")).toEqual([{ month: 3, day: 1 }]);
  });
});

describe("getEmployeesWithBirthdayToday", () => {
  let repo: InMemoryEmployeeRepository;

  beforeEach(() => {
    repo = new InMemoryEmployeeRepository();
  });

  it("matches employees whose birthday is today in their own timezone", async () => {
    const match = await repo.create({ fullName: "Ada Lovelace", birthdate: "1990-07-22", timezone: "America/New_York" });
    await repo.create({ fullName: "Someone Else", birthdate: "1990-03-15", timezone: "America/New_York" });

    const result = await getEmployeesWithBirthdayToday(repo, "America/New_York", "2026-07-22");

    expect(result.map((e) => e.id)).toEqual([match.id]);
  });

  it("scopes matches to the requested timezone group, excluding same-birthday employees in other timezones", async () => {
    const nyEmployee = await repo.create({ fullName: "NY Person", birthdate: "1990-07-22", timezone: "America/New_York" });
    const tokyoEmployee = await repo.create({ fullName: "Tokyo Person", birthdate: "1990-07-22", timezone: "Asia/Tokyo" });

    const nyResult = await getEmployeesWithBirthdayToday(repo, "America/New_York", "2026-07-22");
    const tokyoResult = await getEmployeesWithBirthdayToday(repo, "Asia/Tokyo", "2026-07-22");

    expect(nyResult.map((e) => e.id)).toEqual([nyEmployee.id]);
    expect(tokyoResult.map((e) => e.id)).toEqual([tokyoEmployee.id]);
  });

  it("excludes opted-out employees", async () => {
    const employee = await repo.create({ fullName: "Opted Out", birthdate: "1990-07-22", timezone: "UTC" });
    await repo.setOptOut(employee.id, true);

    const result = await getEmployeesWithBirthdayToday(repo, "UTC", "2026-07-22");

    expect(result).toEqual([]);
  });

  it("applies the Feb 29 fallback: a Feb-29-born employee is matched on Feb 28 in a non-leap year", async () => {
    const employee = await repo.create({ fullName: "Leap Baby", birthdate: "2000-02-29", timezone: "UTC" });

    const result = await getEmployeesWithBirthdayToday(repo, "UTC", "2026-02-28");

    expect(result.map((e) => e.id)).toEqual([employee.id]);
  });

  it("does not apply the Feb 29 fallback in a leap year, keeping Feb 28 and Feb 29 employees distinct", async () => {
    const feb28Employee = await repo.create({ fullName: "Feb 28", birthdate: "1990-02-28", timezone: "UTC" });
    const feb29Employee = await repo.create({ fullName: "Feb 29", birthdate: "2000-02-29", timezone: "UTC" });

    const result = await getEmployeesWithBirthdayToday(repo, "UTC", "2028-02-28");

    expect(result.map((e) => e.id)).toEqual([feb28Employee.id]);
    expect(result.map((e) => e.id)).not.toContain(feb29Employee.id);
  });

  it("does not double-count a Feb-29-born employee against both match keys", async () => {
    const employee = await repo.create({ fullName: "Leap Baby", birthdate: "2000-02-29", timezone: "UTC" });

    const result = await getEmployeesWithBirthdayToday(repo, "UTC", "2026-02-28");

    expect(result.filter((e) => e.id === employee.id)).toHaveLength(1);
  });
});

describe("formatBirthdayDisplay", () => {
  it("formats a date as DD/MM/YYYY", () => {
    expect(formatBirthdayDisplay("1990-08-15")).toBe("15/08/1990");
  });

  it("formats Feb 29 correctly", () => {
    expect(formatBirthdayDisplay("2000-02-29")).toBe("29/02/2000");
  });
});

describe("daysUntilNextBirthday", () => {
  it("returns 0 and isToday=true when the birthday is today", () => {
    const today = new Date(2026, 6, 23); // July 23, 2026
    expect(daysUntilNextBirthday("1990-07-23", today)).toEqual({ daysUntil: 0, isToday: true });
  });

  it("returns 1 for tomorrow's birthday", () => {
    const today = new Date(2026, 6, 23);
    expect(daysUntilNextBirthday("1990-07-24", today)).toEqual({ daysUntil: 1, isToday: false });
  });

  it("wraps around to next year for a birthday that already passed this year", () => {
    const today = new Date(2026, 6, 23);
    const result = daysUntilNextBirthday("1990-07-22", today);
    expect(result.isToday).toBe(false);
    expect(result.daysUntil).toBeGreaterThan(360);
  });

  it("handles the Dec 31 -> Jan 1 year-boundary wraparound", () => {
    const today = new Date(2026, 11, 31);
    expect(daysUntilNextBirthday("1990-01-01", today)).toEqual({ daysUntil: 1, isToday: false });
  });

  it("applies the Feb 29 fallback: matched on Feb 28 in a non-leap year", () => {
    const feb28NonLeap = new Date(2026, 1, 28);
    expect(daysUntilNextBirthday("2000-02-29", feb28NonLeap)).toEqual({ daysUntil: 0, isToday: true });
  });

  it("does not apply the Feb 29 fallback in a leap year", () => {
    const feb28Leap = new Date(2028, 1, 28);
    expect(daysUntilNextBirthday("2000-02-29", feb28Leap)).toEqual({ daysUntil: 1, isToday: false });

    const feb29Leap = new Date(2028, 1, 29);
    expect(daysUntilNextBirthday("2000-02-29", feb29Leap)).toEqual({ daysUntil: 0, isToday: true });
  });
});

describe("listDistinctTimezones", () => {
  it("returns the sorted set of timezones in use, including opted-out employees", async () => {
    const repo = new InMemoryEmployeeRepository();
    await repo.create({ fullName: "A", birthdate: "1990-01-01", timezone: "Asia/Tokyo" });
    const b = await repo.create({ fullName: "B", birthdate: "1990-01-01", timezone: "America/New_York" });
    await repo.create({ fullName: "C", birthdate: "1990-01-01", timezone: "Asia/Tokyo" });
    await repo.setOptOut(b.id, true);

    const result = await listDistinctTimezones(repo);

    expect(result).toEqual(["America/New_York", "Asia/Tokyo"]);
  });
});
