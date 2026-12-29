import { EventReminder, EventReminderInput, ReminderOffset } from "./eventTypes.js";

const DEFAULT_REMINDER_HOUR = 9; // 9:00 AM local, used when the event itself has no specific time

/** Day-granularity offsets -- "at_event_time" is 0 days before, same computation path as the others. */
const OFFSET_DAYS: Record<"at_event_time" | "on_day" | "1_day_before" | "3_days_before" | "7_days_before", number> = {
  at_event_time: 0,
  on_day: 0,
  "1_day_before": 1,
  "3_days_before": 3,
  "7_days_before": 7,
};

/** Sub-day offsets, computed by subtracting straight from the event's own exact instant rather than shifting calendar days. */
const OFFSET_MINUTES_BEFORE: Record<"15_min_before" | "30_min_before" | "1_hour_before", number> = {
  "15_min_before": 15,
  "30_min_before": 30,
  "1_hour_before": 60,
};

function isDayOffset(offset: ReminderOffset): offset is keyof typeof OFFSET_DAYS {
  return offset in OFFSET_DAYS;
}

function isMinuteOffset(offset: ReminderOffset): offset is keyof typeof OFFSET_MINUTES_BEFORE {
  return offset in OFFSET_MINUTES_BEFORE;
}

/** How far `timezone`'s local time is ahead of UTC at `instant`, in milliseconds. */
function tzOffsetMs(instant: Date, timezone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? "0");
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - instant.getTime();
}

/** Converts a wall-clock (year, month, day, hour, minute) as observed in `timezone` to the equivalent UTC instant. */
export function zonedTimeToUtc(year: number, month: number, day: number, hour: number, minute: number, timezone: string): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const offsetMs = tzOffsetMs(new Date(guess), timezone);
  return new Date(guess - offsetMs);
}

/**
 * The reverse of zonedTimeToUtc: the "YYYY-MM-DDTHH:MM" wall-clock string
 * `instant` corresponds to when observed in `timezone`. Used when a custom
 * reminder's already-computed UTC instant needs to be re-expressed as a
 * fresh "customDateTime" input (e.g. when duplicating an event) -- passing
 * the raw UTC instant string back into computeScheduledFor's "custom"
 * branch would apply the timezone conversion a second time and silently
 * shift the result for any non-UTC event. Round-tripping through this
 * function first (UTC -> wall-clock-in-tz -> back through
 * computeScheduledFor) is what keeps it an identity operation.
 */
export function utcInstantToZonedWallClock(instant: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/**
 * The UTC instant a reminder should fire at, given the event's date/time/timezone
 * and the reminder's own offset.
 *  - "custom" uses `customDateTime` verbatim (a "YYYY-MM-DDTHH:MM" string, e.g.
 *    from a datetime-local input), interpreted as wall-clock time in the event's
 *    own timezone.
 *  - "at_event_time"/"on_day"/"N_days_before" fire at the event's own time of
 *    day (or 9 AM local if the event has no specific time), on the event's own
 *    day or N days before it.
 *  - "15_min_before"/"30_min_before"/"1_hour_before" are computed by
 *    subtracting straight from the event's own exact instant (not by shifting
 *    calendar days first), since they're sub-day precision.
 */
export function computeScheduledFor(
  eventDate: string,
  eventTime: string | null | undefined,
  timezone: string,
  reminder: Pick<EventReminderInput, "offset" | "customDateTime">
): Date {
  if (reminder.offset === "custom") {
    if (!reminder.customDateTime) {
      throw new Error('customDateTime is required when offset is "custom"');
    }
    const [datePart, timePart] = reminder.customDateTime.split("T");
    const [cy, cm, cd] = (datePart ?? "").split("-").map(Number) as [number, number, number];
    const [ch, cmin] = (timePart ?? `${DEFAULT_REMINDER_HOUR}:00`).split(":").map(Number) as [number, number];
    return zonedTimeToUtc(cy, cm, cd, ch, cmin, timezone);
  }

  const [year, month, day] = eventDate.split("-").map(Number) as [number, number, number];
  const [hour, minute] = eventTime ? (eventTime.split(":").map(Number) as [number, number]) : [DEFAULT_REMINDER_HOUR, 0];

  if (isDayOffset(reminder.offset)) {
    const daysBefore = OFFSET_DAYS[reminder.offset];
    // Shift the calendar date first (at UTC-midnight granularity, so it's a
    // pure calendar operation), then convert date + time-of-day to a UTC
    // instant in a single step -- avoids DST double-shifting near the
    // event's own zone.
    const base = new Date(Date.UTC(year, month - 1, day));
    base.setUTCDate(base.getUTCDate() - daysBefore);
    return zonedTimeToUtc(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate(), hour, minute, timezone);
  }

  if (isMinuteOffset(reminder.offset)) {
    const eventInstant = zonedTimeToUtc(year, month, day, hour, minute, timezone);
    const minutesBefore = OFFSET_MINUTES_BEFORE[reminder.offset];
    return new Date(eventInstant.getTime() - minutesBefore * 60 * 1000);
  }

  throw new Error(`Unrecognized reminder offset: "${reminder.offset}"`);
}

export interface ReminderCreateSpec {
  offset: ReminderOffset;
  customDateTime: Date | null;
  enabled: boolean;
  channel: "email" | "in_app";
  scheduledFor: Date;
}

export interface ReminderUpdateSpec {
  id: string;
  enabled: boolean;
  channel: "email" | "in_app";
  /**
   * Present only when this reminder's own offset/customDateTime changed, or
   * its still-pending fire time needs to track a changed event date/time --
   * the repository should recompute scheduledFor, reset status to
   * "scheduled", and clear sentAt/error. Absent means "leave
   * scheduledFor/status/sentAt/error alone", so an edit to an unrelated
   * field (e.g. the event's description) never disturbs a reminder that's
   * already fired.
   */
  reschedule?: { scheduledFor: Date; customDateTime: Date | null };
}

export interface ReminderDiffPlan {
  toCreate: ReminderCreateSpec[];
  toUpdate: ReminderUpdateSpec[];
  toDeleteIds: string[];
}

/**
 * Reconciles an event's existing reminders against a newly submitted list,
 * matched by id -- an input with no `id` is a brand-new reminder; an input
 * whose `id` isn't found among `existing` is treated the same way (e.g. it
 * was deleted elsewhere between load and save). This is what makes "edit
 * the event's description and save" a no-op for reminders that didn't
 * actually change, instead of the old behavior of unconditionally deleting
 * and recreating every reminder on every save (which reset already-sent
 * reminders back to "scheduled" with a past fire time -- see bug report).
 *
 * Whether a matched reminder's fire time "changed" is decided by recomputing
 * it from the *current* event date/time/timezone and comparing the result
 * against what's already stored, rather than by comparing raw offset/string
 * fields -- which also makes an event's date moving naturally reschedule its
 * still-pending offset-based reminders (they recompute to a new instant),
 * while leaving "custom" reminders alone (their computation doesn't depend
 * on the event's date/time at all, so recomputing them is a no-op), without
 * needing a separate "did the event's schedule change" flag.
 */
export function diffReminders(
  existing: EventReminder[],
  incoming: EventReminderInput[],
  eventDate: string,
  eventTime: string | null,
  timezone: string
): ReminderDiffPlan {
  const existingById = new Map(existing.map((r) => [r.id, r]));
  const keptIds = new Set<string>();
  const toCreate: ReminderCreateSpec[] = [];
  const toUpdate: ReminderUpdateSpec[] = [];

  for (const input of incoming) {
    const match = input.id ? existingById.get(input.id) : undefined;
    const enabled = input.enabled ?? true;
    const channel = input.channel ?? "email";
    const recomputed = computeScheduledFor(eventDate, eventTime, timezone, input);

    if (!match) {
      toCreate.push({
        offset: input.offset,
        customDateTime: input.offset === "custom" ? recomputed : null,
        enabled,
        channel,
        scheduledFor: recomputed,
      });
      continue;
    }

    keptIds.add(match.id);
    const fireTimeChanged = match.offset !== input.offset || recomputed.getTime() !== new Date(match.scheduledFor).getTime();

    if (match.status === "scheduled" && fireTimeChanged) {
      toUpdate.push({
        id: match.id,
        enabled,
        channel,
        reschedule: { scheduledFor: recomputed, customDateTime: input.offset === "custom" ? recomputed : null },
      });
    } else if (enabled !== match.enabled || channel !== match.channel) {
      // Already sent/failed, or nothing about its timing changed -- only the
      // enabled toggle and delivery channel are still safe to apply.
      toUpdate.push({ id: match.id, enabled, channel });
    }
    // else: this reminder is completely unchanged -- no write at all.
  }

  const toDeleteIds = existing.filter((r) => !keptIds.has(r.id)).map((r) => r.id);
  return { toCreate, toUpdate, toDeleteIds };
}

/**
 * The UTC instant a preparation task's one-off deadline reminder should fire
 * at: (dueDate, dueTime or 9 AM local if unset) minus `offsetMinutes`,
 * interpreted in `timezone` (the parent event's timezone -- preparation
 * tasks don't have their own). Same wall-clock-in-timezone math as
 * computeScheduledFor, just reused directly rather than routed through the
 * EventReminderInput-shaped offset system, since this isn't a recurring
 * offset like "1 day before" -- it's a single fixed point before one task's
 * deadline.
 */
export function computePreparationTaskReminderInstant(dueDate: string, dueTime: string | null, timezone: string, offsetMinutes: number): Date {
  const [year, month, day] = dueDate.split("-").map(Number) as [number, number, number];
  const [hour, minute] = dueTime ? (dueTime.split(":").map(Number) as [number, number]) : [DEFAULT_REMINDER_HOUR, 0];
  const dueInstant = zonedTimeToUtc(year, month, day, hour, minute, timezone);
  return new Date(dueInstant.getTime() - offsetMinutes * 60 * 1000);
}
