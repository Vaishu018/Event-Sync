import { EmployeeRepository } from "./repository.js";
import { Employee } from "./types.js";

export interface BirthdayMatchKey {
  month: number;
  day: number;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** The calendar date (YYYY-MM-DD) that `instant` falls on as observed in `timezone`. */
export function localDateString(instant: Date, timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

/**
 * The (month, day) pairs that count as "today" for birthday matching,
 * applying the org's Feb 29 policy: in a non-leap year, Feb 28 also matches
 * employees born Feb 29 (PRD §7.3 default fallback rule).
 */
export function birthdayMatchKeysForDate(dateStr: string): BirthdayMatchKey[] {
  const [year, month, day] = dateStr.split("-").map(Number) as [number, number, number];
  const keys: BirthdayMatchKey[] = [{ month, day }];
  if (month === 2 && day === 28 && !isLeapYear(year)) {
    keys.push({ month: 2, day: 29 });
  }
  return keys;
}

/**
 * Employees whose birthday falls on `date` (already resolved to a local
 * calendar date for `timezone`), scoped to employees in that timezone group
 * so the same person isn't matched once per timezone cron. Opted-out
 * employees are excluded via `EmployeeRepository.findByBirthdayMonthDay`.
 */
export async function getEmployeesWithBirthdayToday(
  repo: EmployeeRepository,
  timezone: string,
  date: string
): Promise<Employee[]> {
  const keys = birthdayMatchKeysForDate(date);
  const seen = new Set<string>();
  const matches: Employee[] = [];
  for (const key of keys) {
    const found = await repo.findByBirthdayMonthDay(key.month, key.day);
    for (const employee of found) {
      if (employee.timezone === timezone && !seen.has(employee.id)) {
        seen.add(employee.id);
        matches.push(employee);
      }
    }
  }
  return matches;
}

/** The local hour/minute (24h) that `instant` falls on as observed in `timezone`. */
export function localHourMinute(instant: Date, timezone: string): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  return { hour, minute };
}

export interface NextBirthdayInfo {
  daysUntil: number;
  isToday: boolean;
}

/**
 * Days until the next occurrence of `birthdate` as observed at server/local
 * time, and whether it's today — used by the HR admin dashboard to sort the
 * employee list soonest-first and flag "today"/"upcoming within 7 days".
 * Unlike `getEmployeesWithBirthdayToday`, this isn't timezone-scoped to a
 * single employee group; it's a simple wall-clock convenience for the admin
 * UI, not the timezone-aware scheduler path. Applies the same Feb 29 policy
 * (`isLeapYear`) as the rest of this module.
 */
export function daysUntilNextBirthday(birthdate: string, now: Date = new Date()): NextBirthdayInfo {
  const [, month, day] = birthdate.split("-").map(Number) as [number, number, number];
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dayForYear = (year: number) => (month === 2 && day === 29 && !isLeapYear(year) ? 28 : day);

  let year = todayMidnight.getFullYear();
  let next = new Date(year, month - 1, dayForYear(year));
  if (next < todayMidnight) {
    year += 1;
    next = new Date(year, month - 1, dayForYear(year));
  }

  const daysUntil = Math.round((next.getTime() - todayMidnight.getTime()) / 86400000);
  return { daysUntil, isToday: daysUntil === 0 };
}

/** Formats a birthdate (stored as YYYY-MM-DD) for display as DD/MM/YYYY. */
export function formatBirthdayDisplay(birthdate: string): string {
  const [year, month, day] = birthdate.split("-");
  return `${day}/${month}/${year}`;
}

/** Distinct timezones currently in use across all employees (opted-out included, since they still need a group to belong to if reversed). */
export async function listDistinctTimezones(repo: EmployeeRepository): Promise<string[]> {
  const employees = await repo.list({ includeOptedOut: true });
  return Array.from(new Set(employees.map((e) => e.timezone))).sort();
}
