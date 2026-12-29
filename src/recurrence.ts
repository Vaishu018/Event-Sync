import { RecurrenceRule } from "./eventTypes.js";

/**
 * Occurrences are generated up front, all at once, capped at this many rows
 * (including the anchor) -- a "never"-ending series only gets this many
 * future occurrences materialized; there's no background job yet to keep
 * extending it further once they run out. Covers a year of weekly events,
 * ~7 weeks of daily ones, or decades of monthly/yearly ones.
 */
export const MAX_GENERATED_OCCURRENCES = 52;

function parseDateOnly(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

function formatDateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Adds one interval of the rule's frequency to `date`, clamping the day-of-month when the target month is shorter (e.g. Jan 31 monthly -> Feb 28). */
function addInterval(date: Date, rule: RecurrenceRule): Date {
  const d = new Date(date);
  if (rule.frequency === "daily") {
    d.setUTCDate(d.getUTCDate() + rule.interval);
    return d;
  }
  if (rule.frequency === "weekly") {
    d.setUTCDate(d.getUTCDate() + rule.interval * 7);
    return d;
  }
  // monthly and yearly both reduce to "add N months, clamping the day to the
  // target month's length" -- yearly is just interval*12 months, which also
  // naturally clamps a Feb 29 anchor down to Feb 28 in a non-leap year.
  const monthsToAdd = rule.frequency === "yearly" ? rule.interval * 12 : rule.interval;
  const anchorDay = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + monthsToAdd);
  const daysInTargetMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(anchorDay, daysInTargetMonth));
  return d;
}

/**
 * Every occurrence date for `rule` starting from (and including) `anchorDate`,
 * stopping at whichever comes first: the rule's own end condition, or
 * MAX_GENERATED_OCCURRENCES. Always returns at least [anchorDate].
 */
export function generateOccurrenceDates(anchorDate: string, rule: RecurrenceRule, maxCount: number = MAX_GENERATED_OCCURRENCES): string[] {
  const dates: string[] = [anchorDate];
  const endDateLimit = rule.endType === "until_date" && rule.endDate ? parseDateOnly(rule.endDate) : null;
  const countLimit = rule.endType === "after_count" && rule.endCount ? rule.endCount : Infinity;

  let current = parseDateOnly(anchorDate);
  while (dates.length < countLimit && dates.length < maxCount) {
    current = addInterval(current, rule);
    if (endDateLimit && current.getTime() > endDateLimit.getTime()) break;
    dates.push(formatDateOnly(current));
  }
  return dates;
}

/** Whole days between two YYYY-MM-DD dates (b - a); negative if b is earlier. */
export function daysBetween(a: string, b: string): number {
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((parseDateOnly(b).getTime() - parseDateOnly(a).getTime()) / msPerDay);
}

/** Adds `days` whole days to a YYYY-MM-DD date. */
export function addDays(date: string, days: number): string {
  const d = parseDateOnly(date);
  d.setUTCDate(d.getUTCDate() + days);
  return formatDateOnly(d);
}
