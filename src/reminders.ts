import { daysUntilNextBirthday, formatBirthdayDisplay } from "./birthdayDetection.js";
import { EmployeeRepository } from "./repository.js";
import { Employee } from "./types.js";

export interface UpcomingBirthday {
  employee: Employee;
  daysUntil: number;
}

/**
 * Employees (opt-outs excluded via `list()`'s default) whose next birthday
 * falls within `withinDays` days from `now`, soonest first. Wall-clock only
 * (like `daysUntilNextBirthday` itself) — this is an HR-facing convenience,
 * not the timezone-scoped detection path the scheduler uses to render posters.
 */
export async function getUpcomingBirthdays(
  repo: EmployeeRepository,
  now: Date = new Date(),
  withinDays: number = 7
): Promise<UpcomingBirthday[]> {
  const employees = await repo.list();
  return employees
    .map((employee) => ({ employee, daysUntil: daysUntilNextBirthday(employee.birthdate, now).daysUntil }))
    .filter((entry) => entry.daysUntil <= withinDays)
    .sort((a, b) => a.daysUntil - b.daysUntil);
}

/** Employees whose birthday is exactly tomorrow relative to `now`. */
export async function getEmployeesWithBirthdayTomorrow(repo: EmployeeRepository, now: Date = new Date()): Promise<Employee[]> {
  const upcoming = await getUpcomingBirthdays(repo, now, 1);
  return upcoming.filter((entry) => entry.daysUntil === 1).map((entry) => entry.employee);
}

export interface ReminderEmail {
  subject: string;
  text: string;
}

/** A weekly heads-up to HR listing everyone with a birthday in the next 7 days. */
export function formatWeeklyDigestEmail(upcoming: UpcomingBirthday[], now: Date = new Date()): ReminderEmail {
  const weekOf = now.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  if (upcoming.length === 0) {
    return {
      subject: `Upcoming birthdays: none in the next 7 days (week of ${weekOf})`,
      text: `No employees have a birthday in the next 7 days as of ${weekOf}.`,
    };
  }
  const lines = upcoming.map((entry) => {
    const when = entry.daysUntil === 0 ? "today" : entry.daysUntil === 1 ? "tomorrow" : `in ${entry.daysUntil} days`;
    const dept = entry.employee.department ? ` (${entry.employee.department})` : "";
    return `- ${entry.employee.fullName}${dept} — ${formatBirthdayDisplay(entry.employee.birthdate)}, ${when}`;
  });
  return {
    subject: `Upcoming birthdays: ${upcoming.length} in the next 7 days (week of ${weekOf})`,
    text: `Birthdays coming up in the next 7 days as of ${weekOf}:\n\n${lines.join("\n")}`,
  };
}

/** A same-batch, one-day-before heads-up to HR for a single employee. */
export function formatOneDayBeforeEmail(employee: Employee): ReminderEmail {
  const dept = employee.department ? ` (${employee.department})` : "";
  return {
    subject: `Reminder: ${employee.fullName}'s birthday is tomorrow`,
    text: `${employee.fullName}${dept}'s birthday is tomorrow (${formatBirthdayDisplay(employee.birthdate)}). Their poster is attached here — feel free to share it on WhatsApp or wherever your team celebrates, ahead of the official send tomorrow.`,
  };
}
