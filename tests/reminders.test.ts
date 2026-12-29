import { beforeEach, describe, expect, it } from "vitest";
import { InMemoryEmployeeRepository } from "../src/inMemoryRepository.js";
import { formatOneDayBeforeEmail, formatWeeklyDigestEmail, getEmployeesWithBirthdayTomorrow, getUpcomingBirthdays } from "../src/reminders.js";

describe("getUpcomingBirthdays", () => {
  let repo: InMemoryEmployeeRepository;

  beforeEach(() => {
    repo = new InMemoryEmployeeRepository();
  });

  it("includes employees within the window, sorted soonest-first", async () => {
    const now = new Date(2026, 6, 27); // Jul 27, 2026
    await repo.create({ fullName: "In 5 days", birthdate: "1990-08-01", timezone: "UTC" });
    await repo.create({ fullName: "Tomorrow", birthdate: "1990-07-28", timezone: "UTC" });
    await repo.create({ fullName: "Too far", birthdate: "1990-09-01", timezone: "UTC" });

    const upcoming = await getUpcomingBirthdays(repo, now, 7);

    expect(upcoming.map((u) => u.employee.fullName)).toEqual(["Tomorrow", "In 5 days"]);
    expect(upcoming[0]!.daysUntil).toBe(1);
  });

  it("excludes opted-out employees", async () => {
    const now = new Date(2026, 6, 27);
    const employee = await repo.create({ fullName: "Opted Out", birthdate: "1990-07-28", timezone: "UTC" });
    await repo.setOptOut(employee.id, true);

    const upcoming = await getUpcomingBirthdays(repo, now, 7);

    expect(upcoming).toEqual([]);
  });

  it("returns an empty list when nobody is within the window", async () => {
    const now = new Date(2026, 6, 27);
    await repo.create({ fullName: "Too far", birthdate: "1990-09-01", timezone: "UTC" });

    expect(await getUpcomingBirthdays(repo, now, 7)).toEqual([]);
  });
});

describe("getEmployeesWithBirthdayTomorrow", () => {
  let repo: InMemoryEmployeeRepository;

  beforeEach(() => {
    repo = new InMemoryEmployeeRepository();
  });

  it("matches only employees whose birthday is exactly tomorrow", async () => {
    const now = new Date(2026, 6, 27);
    await repo.create({ fullName: "Tomorrow", birthdate: "1990-07-28", timezone: "UTC" });
    await repo.create({ fullName: "Today", birthdate: "1990-07-27", timezone: "UTC" });
    await repo.create({ fullName: "In 2 days", birthdate: "1990-07-29", timezone: "UTC" });

    const matches = await getEmployeesWithBirthdayTomorrow(repo, now);

    expect(matches.map((e) => e.fullName)).toEqual(["Tomorrow"]);
  });
});

describe("formatWeeklyDigestEmail", () => {
  it("lists every upcoming employee with a human-readable timeframe", () => {
    const now = new Date(2026, 6, 27);
    const email = formatWeeklyDigestEmail(
      [
        { employee: { fullName: "Ada Lovelace", department: "Engineering", birthdate: "1990-07-28" } as any, daysUntil: 1 },
        { employee: { fullName: "Grace Hopper", department: null, birthdate: "1985-07-27" } as any, daysUntil: 0 },
      ],
      now
    );

    expect(email.subject).toContain("2");
    expect(email.text).toContain("Ada Lovelace (Engineering)");
    expect(email.text).toContain("tomorrow");
    expect(email.text).toContain("Grace Hopper");
    expect(email.text).toContain("today");
  });

  it("says so explicitly when nobody has an upcoming birthday", () => {
    const email = formatWeeklyDigestEmail([], new Date(2026, 6, 27));
    expect(email.subject).toContain("none");
    expect(email.text).toContain("No employees have a birthday");
  });
});

describe("formatOneDayBeforeEmail", () => {
  it("names the employee and mentions their department when present", () => {
    const email = formatOneDayBeforeEmail({ fullName: "Ada Lovelace", department: "Engineering", birthdate: "1990-05-14" } as any);
    expect(email.subject).toContain("Ada Lovelace");
    expect(email.text).toContain("(Engineering)");
  });

  it("omits the department parenthetical when there isn't one", () => {
    const email = formatOneDayBeforeEmail({ fullName: "Ada Lovelace", department: null, birthdate: "1990-05-14" } as any);
    expect(email.text).not.toContain("()");
  });
});
