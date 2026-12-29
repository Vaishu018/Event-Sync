import { describe, expect, it } from "vitest";
import { computeScheduledFor, diffReminders, zonedTimeToUtc } from "../src/eventReminders.js";
import { EventReminder } from "../src/eventTypes.js";

describe("zonedTimeToUtc", () => {
  it("returns the instant unchanged for UTC", () => {
    const instant = zonedTimeToUtc(2026, 11, 5, 9, 0, "UTC");
    expect(instant.toISOString()).toBe("2026-11-05T09:00:00.000Z");
  });

  it("converts a wall-clock time in a positive-offset timezone to the correct UTC instant", () => {
    // 9:00 AM IST (UTC+5:30) on 2026-11-05 == 03:30 UTC the same day.
    const instant = zonedTimeToUtc(2026, 11, 5, 9, 0, "Asia/Kolkata");
    expect(instant.toISOString()).toBe("2026-11-05T03:30:00.000Z");
  });

  it("converts a wall-clock time in a negative-offset timezone to the correct UTC instant", () => {
    // 9:00 AM EST (UTC-5) on 2026-01-15 == 14:00 UTC the same day (winter, no DST).
    const instant = zonedTimeToUtc(2026, 1, 15, 9, 0, "America/New_York");
    expect(instant.toISOString()).toBe("2026-01-15T14:00:00.000Z");
  });
});

describe("computeScheduledFor", () => {
  it("fires on_day at the event's own time, in UTC", () => {
    const instant = computeScheduledFor("2026-12-25", "14:30", "UTC", { offset: "on_day" });
    expect(instant.toISOString()).toBe("2026-12-25T14:30:00.000Z");
  });

  it("fires on_day at 9 AM local when the event has no specific time", () => {
    const instant = computeScheduledFor("2026-12-25", null, "UTC", { offset: "on_day" });
    expect(instant.toISOString()).toBe("2026-12-25T09:00:00.000Z");
  });

  it("fires 1_day_before a day earlier at the event's time", () => {
    const instant = computeScheduledFor("2026-12-25", "10:00", "UTC", { offset: "1_day_before" });
    expect(instant.toISOString()).toBe("2026-12-24T10:00:00.000Z");
  });

  it("fires 3_days_before three days earlier", () => {
    const instant = computeScheduledFor("2026-12-25", "10:00", "UTC", { offset: "3_days_before" });
    expect(instant.toISOString()).toBe("2026-12-22T10:00:00.000Z");
  });

  it("fires 7_days_before seven days earlier", () => {
    const instant = computeScheduledFor("2026-12-25", "10:00", "UTC", { offset: "7_days_before" });
    expect(instant.toISOString()).toBe("2026-12-18T10:00:00.000Z");
  });

  it("crosses a month boundary correctly for N_days_before", () => {
    const instant = computeScheduledFor("2026-03-02", "08:00", "UTC", { offset: "7_days_before" });
    expect(instant.toISOString()).toBe("2026-02-23T08:00:00.000Z");
  });

  it("uses customDateTime verbatim (as event-timezone wall-clock) for a custom offset", () => {
    const instant = computeScheduledFor("2026-12-25", "10:00", "UTC", { offset: "custom", customDateTime: "2026-12-20T16:45" });
    expect(instant.toISOString()).toBe("2026-12-20T16:45:00.000Z");
  });

  it("respects a non-UTC event timezone for N_days_before", () => {
    // Event at 9 AM IST, 1 day before -> previous day 9 AM IST == 03:30 UTC.
    const instant = computeScheduledFor("2026-12-25", "09:00", "Asia/Kolkata", { offset: "1_day_before" });
    expect(instant.toISOString()).toBe("2026-12-24T03:30:00.000Z");
  });

  it("throws when offset is custom but customDateTime is missing", () => {
    expect(() => computeScheduledFor("2026-12-25", "10:00", "UTC", { offset: "custom" })).toThrow();
  });

  it("fires at_event_time at exactly the event's own instant, same as on_day", () => {
    const atEventTime = computeScheduledFor("2026-12-25", "14:30", "UTC", { offset: "at_event_time" });
    const onDay = computeScheduledFor("2026-12-25", "14:30", "UTC", { offset: "on_day" });
    expect(atEventTime.toISOString()).toBe("2026-12-25T14:30:00.000Z");
    expect(atEventTime.getTime()).toBe(onDay.getTime());
  });

  it("fires 15_min_before, 30_min_before, and 1_hour_before relative to the event's exact instant", () => {
    expect(computeScheduledFor("2026-12-25", "14:30", "UTC", { offset: "15_min_before" }).toISOString()).toBe("2026-12-25T14:15:00.000Z");
    expect(computeScheduledFor("2026-12-25", "14:30", "UTC", { offset: "30_min_before" }).toISOString()).toBe("2026-12-25T14:00:00.000Z");
    expect(computeScheduledFor("2026-12-25", "14:30", "UTC", { offset: "1_hour_before" }).toISOString()).toBe("2026-12-25T13:30:00.000Z");
  });

  it("crosses a day boundary correctly for a minute-based offset near midnight", () => {
    expect(computeScheduledFor("2026-12-25", "00:10", "UTC", { offset: "30_min_before" }).toISOString()).toBe("2026-12-24T23:40:00.000Z");
  });

  it("respects a non-UTC timezone for a minute-based offset", () => {
    // 9:00 AM IST == 03:30 UTC; 15 minutes before == 03:15 UTC.
    expect(computeScheduledFor("2026-12-25", "09:00", "Asia/Kolkata", { offset: "15_min_before" }).toISOString()).toBe("2026-12-25T03:15:00.000Z");
  });
});

function sentReminder(overrides: Partial<EventReminder> = {}): EventReminder {
  return {
    id: "reminder-1",
    eventId: "event-1",
    offset: "custom",
    customDateTime: "2026-01-01T09:00:00.000Z",
    enabled: true,
    scheduledFor: "2026-01-01T09:00:00.000Z",
    status: "sent",
    channel: "email",
    retryCount: 0,
    sentAt: "2026-01-01T09:00:05.000Z",
    error: null,
    ...overrides,
  };
}

describe("diffReminders", () => {
  it("leaves an already-sent reminder completely untouched when its own fields are resubmitted unchanged (bug: editing an event used to resend it)", () => {
    const existing = [sentReminder()];
    const incoming = [{ id: "reminder-1", offset: "custom" as const, customDateTime: "2026-01-01T09:00", enabled: true }];

    const plan = diffReminders(existing, incoming, "2026-01-02", null, "UTC");

    expect(plan.toCreate).toHaveLength(0);
    expect(plan.toUpdate).toHaveLength(0);
    expect(plan.toDeleteIds).toHaveLength(0);
  });

  it("only updates `enabled` on an already-sent reminder when just its enabled flag changes, without rescheduling it", () => {
    const existing = [sentReminder()];
    const incoming = [{ id: "reminder-1", offset: "custom" as const, customDateTime: "2026-01-01T09:00", enabled: false }];

    const plan = diffReminders(existing, incoming, "2026-01-02", null, "UTC");

    expect(plan.toUpdate).toEqual([{ id: "reminder-1", enabled: false, channel: "email" }]);
  });

  it("reschedules a still-pending reminder whose own offset/time actually changed", () => {
    const existing: EventReminder[] = [
      { ...sentReminder(), status: "scheduled", sentAt: null, offset: "on_day", customDateTime: null, scheduledFor: "2026-01-01T09:00:00.000Z" },
    ];
    const incoming = [{ id: "reminder-1", offset: "1_day_before" as const, enabled: true }];

    const plan = diffReminders(existing, incoming, "2026-01-01", "09:00", "UTC");

    expect(plan.toUpdate).toHaveLength(1);
    expect(plan.toUpdate[0]!.id).toBe("reminder-1");
    expect(plan.toUpdate[0]!.reschedule?.scheduledFor.toISOString()).toBe("2025-12-31T09:00:00.000Z");
  });

  it("creates a brand-new reminder (no id) without touching existing ones", () => {
    const existing = [sentReminder()];
    const incoming = [
      { id: "reminder-1", offset: "custom" as const, customDateTime: "2026-01-01T09:00", enabled: true },
      { offset: "on_day" as const, enabled: true },
    ];

    const plan = diffReminders(existing, incoming, "2026-02-01", null, "UTC");

    expect(plan.toCreate).toHaveLength(1);
    expect(plan.toCreate[0]!.offset).toBe("on_day");
    expect(plan.toUpdate).toHaveLength(0);
  });

  it("deletes a reminder that's no longer present in the submitted list", () => {
    const existing = [sentReminder(), sentReminder({ id: "reminder-2" })];
    const incoming = [{ id: "reminder-1", offset: "custom" as const, customDateTime: "2026-01-01T09:00", enabled: true }];

    const plan = diffReminders(existing, incoming, "2026-01-02", null, "UTC");

    expect(plan.toDeleteIds).toEqual(["reminder-2"]);
  });

  it("reschedules a still-pending offset-based reminder when the event's own date moves, even though the reminder itself wasn't edited", () => {
    const existing: EventReminder[] = [
      { ...sentReminder(), status: "scheduled", sentAt: null, offset: "on_day", customDateTime: null, scheduledFor: "2026-01-01T09:00:00.000Z" },
    ];
    const incoming = [{ id: "reminder-1", offset: "on_day" as const, enabled: true }];

    const plan = diffReminders(existing, incoming, "2026-01-05", "09:00", "UTC");

    expect(plan.toUpdate).toHaveLength(1);
    expect(plan.toUpdate[0]!.reschedule?.scheduledFor.toISOString()).toBe("2026-01-05T09:00:00.000Z");
  });

  it("leaves a fixed-point custom reminder alone even when the event's own date moves", () => {
    const existing = [sentReminder({ status: "scheduled", sentAt: null })];
    const incoming = [{ id: "reminder-1", offset: "custom" as const, customDateTime: "2026-01-01T09:00", enabled: true }];

    const plan = diffReminders(existing, incoming, "2026-06-01", null, "UTC");

    expect(plan.toUpdate).toHaveLength(0);
  });
});
