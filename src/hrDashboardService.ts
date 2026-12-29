import { daysUntilNextBirthday } from "./birthdayDetection.js";
import { EmployeeRepository } from "./repository.js";
import { Employee } from "./types.js";

export interface DashboardStats {
  totalEmployees: number;
  todayCount: number;
  /** Upcoming within the next 7 days, excluding today itself. */
  upcomingCount: number;
  recentlyAdded: Employee[];
}

export interface BirthdayLists {
  today: Employee[];
  upcoming: Employee[];
}

const UPCOMING_WINDOW_DAYS = 7;
const RECENTLY_ADDED_LIMIT = 5;

/** Dashboard summary data for the HR admin UI — total headcount, birthday call-outs, recent additions. */
export class HrDashboardService {
  constructor(private readonly repo: EmployeeRepository) {}

  async getStats(now: Date = new Date()): Promise<DashboardStats> {
    const employees = await this.repo.list({ includeOptedOut: true });
    const { today, upcoming } = this.splitByBirthday(employees, now);

    const recentlyAdded = [...employees]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, RECENTLY_ADDED_LIMIT);

    return {
      totalEmployees: employees.length,
      todayCount: today.length,
      upcomingCount: upcoming.length,
      recentlyAdded,
    };
  }

  async getBirthdayLists(now: Date = new Date()): Promise<BirthdayLists> {
    const employees = await this.repo.list({ includeOptedOut: true });
    return this.splitByBirthday(employees, now);
  }

  private splitByBirthday(employees: Employee[], now: Date): BirthdayLists {
    const today: Employee[] = [];
    const upcoming: Employee[] = [];

    for (const employee of employees) {
      const { daysUntil, isToday } = daysUntilNextBirthday(employee.birthdate, now);
      if (isToday) {
        today.push(employee);
      } else if (daysUntil > 0 && daysUntil <= UPCOMING_WINDOW_DAYS) {
        upcoming.push(employee);
      }
    }

    upcoming.sort((a, b) => daysUntilNextBirthday(a.birthdate, now).daysUntil - daysUntilNextBirthday(b.birthdate, now).daysUntil);
    return { today, upcoming };
  }
}
