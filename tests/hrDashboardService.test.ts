import { beforeEach, describe, expect, it } from "vitest";
import { HrDashboardService } from "../src/hrDashboardService.js";
import { InMemoryEmployeeRepository } from "../src/inMemoryRepository.js";

describe("HrDashboardService", () => {
  let repo: InMemoryEmployeeRepository;
  let service: HrDashboardService;
  const now = new Date(2026, 6, 23); // July 23, 2026

  beforeEach(() => {
    repo = new InMemoryEmployeeRepository();
    service = new HrDashboardService(repo);
  });

  it("counts total employees including opted-out ones", async () => {
    const a = await repo.create({ fullName: "Ada Lovelace", birthdate: "1990-01-01", timezone: "UTC" });
    await repo.create({ fullName: "Grace Hopper", birthdate: "1990-01-02", timezone: "UTC" });
    await repo.setOptOut(a.id, true);

    const stats = await service.getStats(now);

    expect(stats.totalEmployees).toBe(2);
  });

  it("counts employees whose birthday is today", async () => {
    await repo.create({ fullName: "Today Person", birthdate: "1990-07-23", timezone: "UTC" });
    await repo.create({ fullName: "Not Today", birthdate: "1990-01-01", timezone: "UTC" });

    const stats = await service.getStats(now);

    expect(stats.todayCount).toBe(1);
  });

  it("counts employees with birthdays in the next 7 days, excluding today", async () => {
    await repo.create({ fullName: "Today Person", birthdate: "1990-07-23", timezone: "UTC" });
    await repo.create({ fullName: "In 3 days", birthdate: "1990-07-26", timezone: "UTC" });
    await repo.create({ fullName: "In 7 days", birthdate: "1990-07-30", timezone: "UTC" });
    await repo.create({ fullName: "In 8 days (too far)", birthdate: "1990-07-31", timezone: "UTC" });

    const stats = await service.getStats(now);

    expect(stats.upcomingCount).toBe(2);
  });

  it("returns the 5 most recently created employees, newest first", async () => {
    for (let i = 0; i < 7; i++) {
      await repo.create({ fullName: `Employee ${i}`, birthdate: "1990-01-01", timezone: "UTC" });
      // ensure distinct createdAt ordering
      await new Promise((resolve) => setTimeout(resolve, 2));
    }

    const stats = await service.getStats(now);

    expect(stats.recentlyAdded).toHaveLength(5);
    expect(stats.recentlyAdded[0]?.fullName).toBe("Employee 6");
    expect(stats.recentlyAdded[4]?.fullName).toBe("Employee 2");
  });

  it("splits today/upcoming lists via getBirthdayLists, sorted soonest-first", async () => {
    const today = await repo.create({ fullName: "Today Person", birthdate: "1990-07-23", timezone: "UTC" });
    const soon = await repo.create({ fullName: "Soon", birthdate: "1990-07-25", timezone: "UTC" });
    const later = await repo.create({ fullName: "Later", birthdate: "1990-07-29", timezone: "UTC" });

    const { today: todayList, upcoming } = await service.getBirthdayLists(now);

    expect(todayList.map((e) => e.id)).toEqual([today.id]);
    expect(upcoming.map((e) => e.id)).toEqual([soon.id, later.id]);
  });
});
