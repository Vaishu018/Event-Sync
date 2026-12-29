import { beforeEach, describe, expect, it } from "vitest";
import { EventValidationError, EventService } from "../src/eventService.js";
import { ReminderNotRetryableError } from "../src/eventRepository.js";
import { InMemoryEventRepository } from "../src/inMemoryEventRepository.js";

describe("EventService", () => {
  let repo: InMemoryEventRepository;
  let service: EventService;

  beforeEach(() => {
    repo = new InMemoryEventRepository();
    service = new EventService(repo);
  });

  describe("createEvent", () => {
    it("creates a valid event with recipients and reminders", async () => {
      const event = await service.createEvent({
        name: "Q1 Town Hall",
        category: "Company Event",
        eventDate: "2026-12-25",
        eventTime: "10:00",
        recipients: [{ type: "email", value: "hr@example.com" }],
        reminders: [{ offset: "1_day_before" }],
      });
      expect(event.id).toBeTruthy();
      expect(event.status).toBe("draft");
      expect(event.priority).toBe("normal");
      expect(event.timezone).toBe("UTC");
      expect(event.recipients).toHaveLength(1);
      expect(event.reminders).toHaveLength(1);
      expect(event.reminders[0]!.status).toBe("scheduled");
      expect(event.reminders[0]!.channel).toBe("email");
      expect(event.reminders[0]!.scheduledFor).toBe("2026-12-24T10:00:00.000Z");
    });

    it("rejects an invalid category", async () => {
      await expect(
        service.createEvent({
          name: "Bad",
          category: "Not A Category" as never,
          eventDate: "2026-12-25",
          recipients: [],
          reminders: [],
        })
      ).rejects.toThrow(EventValidationError);
    });

    it("rejects a missing name", async () => {
      await expect(
        service.createEvent({ name: "", category: "Meeting", eventDate: "2026-12-25", recipients: [], reminders: [] })
      ).rejects.toThrow(EventValidationError);
    });

    it("rejects an invalid eventDate", async () => {
      await expect(
        service.createEvent({ name: "Bad Date", category: "Meeting", eventDate: "not-a-date", recipients: [], reminders: [] })
      ).rejects.toThrow(EventValidationError);
    });

    it("rejects a custom reminder with no customDateTime", async () => {
      await expect(
        service.createEvent({ name: "Custom Reminder", category: "Meeting", eventDate: "2026-12-25", recipients: [], reminders: [{ offset: "custom" }] })
      ).rejects.toThrow(EventValidationError);
    });

    it("rejects an invalid recipient email", async () => {
      await expect(
        service.createEvent({
          name: "Bad Recipient",
          category: "Meeting",
          eventDate: "2026-12-25",
          recipients: [{ type: "email", value: "not-an-email" }],
          reminders: [],
        })
      ).rejects.toThrow(EventValidationError);
    });

    it("rejects a duplicate recipient", async () => {
      await expect(
        service.createEvent({
          name: "Dup Recipient",
          category: "Meeting",
          eventDate: "2026-12-25",
          recipients: [
            { type: "email", value: "a@example.com" },
            { type: "email", value: "a@example.com" },
          ],
          reminders: [],
        })
      ).rejects.toThrow(EventValidationError);
    });

    it("rejects a sub-hour reminder offset when the event has no specific time", async () => {
      await expect(
        service.createEvent({
          name: "No Time Set",
          category: "Meeting",
          eventDate: "2026-12-25",
          recipients: [],
          reminders: [{ offset: "15_min_before" }],
        })
      ).rejects.toThrow(EventValidationError);
    });

    it("rejects an endDate before eventDate", async () => {
      await expect(
        service.createEvent({
          name: "Backwards Range",
          category: "Meeting",
          eventDate: "2026-12-25",
          endDate: "2026-12-20",
          recipients: [],
          reminders: [],
        })
      ).rejects.toThrow(EventValidationError);
    });

    it("refuses to create directly as 'active' with no recipients", async () => {
      await expect(
        service.createEvent({ name: "No Recipients", category: "Meeting", eventDate: "2026-12-25", status: "active", recipients: [], reminders: [] })
      ).rejects.toThrow(EventValidationError);
    });

    it("allows creating as 'active' when at least one recipient is present", async () => {
      const event = await service.createEvent({
        name: "Ready To Go",
        category: "Meeting",
        eventDate: "2026-12-25",
        status: "active",
        recipients: [{ type: "email", value: "a@example.com" }],
        reminders: [],
      });
      expect(event.status).toBe("active");
    });

    it("accepts the 'all' recipient type with no value", async () => {
      const event = await service.createEvent({
        name: "Everyone",
        category: "Company Event",
        eventDate: "2026-12-25",
        recipients: [{ type: "all", value: "" }],
        reminders: [],
      });
      expect(event.recipients[0]!.type).toBe("all");
    });
  });

  describe("updateEvent", () => {
    it("recomputes reminder scheduledFor when the event date changes", async () => {
      const created = await service.createEvent({
        name: "Shifted Event",
        category: "Meeting",
        eventDate: "2026-12-25",
        eventTime: "10:00",
        recipients: [],
        reminders: [{ offset: "on_day" }],
      });
      expect(created.reminders[0]!.scheduledFor).toBe("2026-12-25T10:00:00.000Z");

      const updated = await service.updateEvent(created.id, { eventDate: "2026-12-30" });
      expect(updated.reminders[0]!.scheduledFor).toBe("2026-12-30T10:00:00.000Z");
    });

    it("accepts a sub-hour reminder added via update, using the event's EXISTING time, even when eventTime isn't part of this update payload (bug: used to falsely reject it)", async () => {
      const created = await service.createEvent({
        name: "Already Has A Time",
        category: "Meeting",
        eventDate: "2026-12-25",
        eventTime: "14:00",
        recipients: [],
        reminders: [],
      });

      const updated = await service.updateEvent(created.id, { reminders: [{ offset: "15_min_before" }] });
      expect(updated.reminders[0]!.scheduledFor).toBe("2026-12-25T13:45:00.000Z");
    });

    it("still rejects a sub-hour reminder via update when the event genuinely has no time set", async () => {
      const created = await service.createEvent({ name: "No Time", category: "Meeting", eventDate: "2026-12-25", recipients: [], reminders: [] });
      await expect(service.updateEvent(created.id, { reminders: [{ offset: "30_min_before" }] })).rejects.toThrow(EventValidationError);
    });

    it("validates endDate against the EXISTING eventDate when only endDate is part of this update (bug: used to silently skip this check)", async () => {
      const created = await service.createEvent({ name: "Late December", category: "Meeting", eventDate: "2026-12-25", recipients: [], reminders: [] });
      await expect(service.updateEvent(created.id, { endDate: "2026-01-01" })).rejects.toThrow(EventValidationError);
    });

    it("validates eventDate against the EXISTING endDate when only eventDate is part of this update", async () => {
      const created = await service.createEvent({
        name: "Has An End Date",
        category: "Meeting",
        eventDate: "2026-06-01",
        endDate: "2026-06-05",
        recipients: [],
        reminders: [],
      });
      await expect(service.updateEvent(created.id, { eventDate: "2026-06-10" })).rejects.toThrow(EventValidationError);
    });

    it("leaves recipients/reminders untouched when not included in the update", async () => {
      const created = await service.createEvent({
        name: "Untouched",
        category: "Meeting",
        eventDate: "2026-12-25",
        recipients: [{ type: "email", value: "a@example.com" }],
        reminders: [{ offset: "on_day" }],
      });
      const updated = await service.updateEvent(created.id, { status: "active" });
      expect(updated.status).toBe("active");
      expect(updated.recipients).toHaveLength(1);
      expect(updated.reminders).toHaveLength(1);
    });

    it("refuses to activate an event with no recipients, even via update", async () => {
      const created = await service.createEvent({ name: "No Recipients Yet", category: "Meeting", eventDate: "2026-12-25", recipients: [], reminders: [] });
      await expect(service.updateEvent(created.id, { status: "active" })).rejects.toThrow(EventValidationError);
    });

    it("does not reset an already-sent reminder when the edit resubmits it unchanged (bug: used to resend it)", async () => {
      const created = await service.createEvent({
        name: "Will Have Fired",
        category: "Meeting",
        eventDate: "2026-01-01",
        recipients: [],
        reminders: [{ offset: "custom", customDateTime: "2026-01-01T09:00" }],
      });
      const reminderId = created.reminders[0]!.id;
      await repo.applyReminderAttempt(reminderId, { kind: "sent" });

      const updated = await service.updateEvent(created.id, {
        description: "just a harmless edit",
        reminders: [{ id: reminderId, offset: "custom", customDateTime: "2026-01-01T09:00", enabled: true }],
      });

      expect(updated.reminders).toHaveLength(1);
      expect(updated.reminders[0]!.id).toBe(reminderId);
      expect(updated.reminders[0]!.status).toBe("sent");
    });

    it("stores a custom reminder's customDateTime as exactly the same instant as scheduledFor (bug: used to drift by the server's local timezone offset)", async () => {
      const created = await service.createEvent({
        name: "Custom Time Consistency",
        category: "Meeting",
        eventDate: "2026-01-01",
        recipients: [],
        reminders: [{ offset: "custom", customDateTime: "2026-03-15T14:30" }],
      });
      expect(created.reminders[0]!.customDateTime).toBe(created.reminders[0]!.scheduledFor);
      expect(created.reminders[0]!.scheduledFor).toBe("2026-03-15T14:30:00.000Z");
    });

    it("deletes a reminder that's dropped from the resubmitted list, and creates one newly added", async () => {
      const created = await service.createEvent({ name: "Add And Remove", category: "Meeting", eventDate: "2026-01-01", recipients: [], reminders: [{ offset: "on_day" }] });
      const originalReminderId = created.reminders[0]!.id;

      const updated = await service.updateEvent(created.id, { reminders: [{ offset: "3_days_before" }] });

      expect(updated.reminders).toHaveLength(1);
      expect(updated.reminders[0]!.id).not.toBe(originalReminderId);
      expect(updated.reminders[0]!.offset).toBe("3_days_before");
    });
  });

  describe("cancelEvent", () => {
    it("sets status to cancelled and cancels every still-pending reminder", async () => {
      const created = await service.createEvent({
        name: "To Cancel",
        category: "Meeting",
        eventDate: "2026-12-25",
        status: "active",
        recipients: [{ type: "email", value: "a@example.com" }],
        reminders: [{ offset: "on_day" }],
      });
      const cancelled = await service.cancelEvent(created.id);
      expect(cancelled.status).toBe("cancelled");
      expect(cancelled.reminders[0]!.status).toBe("cancelled");
    });

    it("does not cancel a reminder that's already sent", async () => {
      const created = await service.createEvent({
        name: "Partially Fired",
        category: "Meeting",
        eventDate: "2026-01-01",
        status: "active",
        recipients: [{ type: "email", value: "a@example.com" }],
        reminders: [{ offset: "custom", customDateTime: "2026-01-01T09:00" }],
      });
      await repo.applyReminderAttempt(created.reminders[0]!.id, { kind: "sent" });

      const cancelled = await service.cancelEvent(created.id);
      expect(cancelled.reminders[0]!.status).toBe("sent");
    });
  });

  describe("new event fields (meetingUrl, isAllDay, tags, ownerId)", () => {
    it("stores meetingUrl, tags, and ownerId as submitted", async () => {
      const created = await service.createEvent({
        name: "Sprint Planning",
        category: "Meeting",
        eventDate: "2026-02-01",
        meetingUrl: "https://meet.example.com/abc",
        tags: ["Q1", "Urgent"],
        ownerId: "employee-123",
        recipients: [],
        reminders: [],
      });
      expect(created.meetingUrl).toBe("https://meet.example.com/abc");
      expect(created.tags).toEqual(["Q1", "Urgent"]);
      expect(created.ownerId).toBe("employee-123");
    });

    it("defaults tags to an empty array and meetingUrl/ownerId to null when omitted", async () => {
      const created = await service.createEvent({ name: "Plain Event", category: "Meeting", eventDate: "2026-02-01", recipients: [], reminders: [] });
      expect(created.tags).toEqual([]);
      expect(created.meetingUrl).toBeNull();
      expect(created.ownerId).toBeNull();
    });

    it("rejects an invalid meetingUrl", async () => {
      await expect(
        service.createEvent({ name: "Bad URL", category: "Meeting", eventDate: "2026-02-01", meetingUrl: "not a url", recipients: [], reminders: [] })
      ).rejects.toThrow(EventValidationError);
    });

    it("rejects duplicate tags", async () => {
      await expect(
        service.createEvent({ name: "Dup Tags", category: "Meeting", eventDate: "2026-02-01", tags: ["Q1", "q1"], recipients: [], reminders: [] })
      ).rejects.toThrow(EventValidationError);
    });

    it("forces eventTime to null for an all-day event even if one was submitted", async () => {
      const created = await service.createEvent({
        name: "All Day Offsite",
        category: "Company Event",
        eventDate: "2026-02-01",
        eventTime: "09:00",
        isAllDay: true,
        recipients: [],
        reminders: [],
      });
      expect(created.isAllDay).toBe(true);
      expect(created.eventTime).toBeNull();
    });

    it("rejects a sub-hour reminder on an all-day event", async () => {
      await expect(
        service.createEvent({
          name: "All Day With Bad Reminder",
          category: "Company Event",
          eventDate: "2026-02-01",
          eventTime: "09:00",
          isAllDay: true,
          recipients: [],
          reminders: [{ offset: "15_min_before" }],
        })
      ).rejects.toThrow(EventValidationError);
    });

    it("re-nulls eventTime on update when isAllDay is flipped on", async () => {
      const created = await service.createEvent({
        name: "Timed Event",
        category: "Meeting",
        eventDate: "2026-02-01",
        eventTime: "14:00",
        recipients: [],
        reminders: [],
      });
      const updated = await service.updateEvent(created.id, { isAllDay: true });
      expect(updated.isAllDay).toBe(true);
      expect(updated.eventTime).toBeNull();
    });

    it("updates tags on an existing event", async () => {
      const created = await service.createEvent({ name: "Tag Me", category: "Meeting", eventDate: "2026-02-01", tags: ["A"], recipients: [], reminders: [] });
      const updated = await service.updateEvent(created.id, { tags: ["B", "C"] });
      expect(updated.tags).toEqual(["B", "C"]);
    });
  });

  describe("listAllTags", () => {
    it("returns the distinct, sorted set of tags across every event", async () => {
      await service.createEvent({ name: "E1", category: "Meeting", eventDate: "2026-02-01", tags: ["Zeta", "Alpha"], recipients: [], reminders: [] });
      await service.createEvent({ name: "E2", category: "Meeting", eventDate: "2026-02-02", tags: ["Alpha", "Beta"], recipients: [], reminders: [] });
      expect(await service.listAllTags()).toEqual(["Alpha", "Beta", "Zeta"]);
    });
  });

  describe("recurrence", () => {
    it("generates one event per occurrence, sharing a seriesId, with incrementing seriesIndex", async () => {
      const anchor = await service.createEvent({
        name: "Weekly Standup",
        category: "Meeting",
        eventDate: "2026-01-05",
        status: "active",
        recurrence: { frequency: "weekly", interval: 1, endType: "after_count", endCount: 3 },
        recipients: [{ type: "email", value: "team@example.com" }],
        reminders: [{ offset: "on_day" }],
      });
      expect(anchor.seriesIndex).toBe(0);
      expect(anchor.seriesId).toBeTruthy();
      expect(anchor.recurrence).toEqual({ frequency: "weekly", interval: 1, endType: "after_count", endCount: 3, endDate: null });

      const { events } = await service.listEvents();
      const series = events.filter((e) => e.seriesId === anchor.seriesId).sort((a, b) => (a.seriesIndex ?? 0) - (b.seriesIndex ?? 0));
      expect(series.map((e) => e.eventDate)).toEqual(["2026-01-05", "2026-01-12", "2026-01-19"]);
      expect(series.map((e) => e.seriesIndex)).toEqual([0, 1, 2]);
      // Every occurrence was published active, with its own real reminder due on its own day.
      series.forEach((e) => {
        expect(e.status).toBe("active");
        expect(e.reminders).toHaveLength(1);
        expect(e.reminders[0]!.scheduledFor.slice(0, 10)).toBe(e.eventDate);
      });
    });

    it("preserves a multi-day event's duration across every generated occurrence", async () => {
      const anchor = await service.createEvent({
        name: "Monthly Offsite",
        category: "Company Event",
        eventDate: "2026-01-10",
        endDate: "2026-01-12",
        recurrence: { frequency: "monthly", interval: 1, endType: "after_count", endCount: 2 },
        recipients: [],
        reminders: [],
      });
      const { events } = await service.listEvents();
      const second = events.find((e) => e.seriesId === anchor.seriesId && e.seriesIndex === 1)!;
      expect(second.eventDate).toBe("2026-02-10");
      expect(second.endDate).toBe("2026-02-12");
    });

    it("drops a 'custom' (fixed-datetime) reminder from every occurrence after the first", async () => {
      const anchor = await service.createEvent({
        name: "Recurring With Custom Reminder",
        category: "Meeting",
        eventDate: "2026-01-05",
        recurrence: { frequency: "daily", interval: 1, endType: "after_count", endCount: 2 },
        recipients: [],
        reminders: [
          { offset: "on_day" },
          { offset: "custom", customDateTime: "2026-01-05T09:00" },
        ],
      });
      expect(anchor.reminders).toHaveLength(2);

      const { events } = await service.listEvents();
      const second = events.find((e) => e.seriesId === anchor.seriesId && e.seriesIndex === 1)!;
      expect(second.reminders).toHaveLength(1);
      expect(second.reminders[0]!.offset).toBe("on_day");
    });

    it("rejects an invalid recurrence rule", async () => {
      await expect(
        service.createEvent({
          name: "Bad Rule",
          category: "Meeting",
          eventDate: "2026-01-05",
          recurrence: { frequency: "weekly", interval: 0, endType: "after_count", endCount: 3 },
          recipients: [],
          reminders: [],
        })
      ).rejects.toThrow(EventValidationError);
    });

    it("leaves a non-recurring event with seriesId/seriesIndex/recurrence all null", async () => {
      const created = await service.createEvent({
        name: "One-off",
        category: "Meeting",
        eventDate: "2026-01-05",
        recipients: [],
        reminders: [],
      });
      expect(created.seriesId).toBeNull();
      expect(created.seriesIndex).toBeNull();
      expect(created.recurrence).toBeNull();
    });
  });

  describe("cancelSeriesFromEvent", () => {
    async function createWeeklySeries() {
      return service.createEvent({
        name: "Weekly Sync",
        category: "Meeting",
        eventDate: "2026-01-05",
        status: "active",
        recurrence: { frequency: "weekly", interval: 1, endType: "after_count", endCount: 4 },
        recipients: [{ type: "email", value: "team@example.com" }],
        reminders: [{ offset: "on_day" }],
      });
    }

    it("cancels this occurrence and every later one, leaving earlier occurrences alone", async () => {
      const anchor = await createWeeklySeries();
      const { events } = await service.listEvents();
      const series = events.filter((e) => e.seriesId === anchor.seriesId).sort((a, b) => (a.seriesIndex ?? 0) - (b.seriesIndex ?? 0));
      const thirdOccurrence = series[2]!; // seriesIndex 2 of 0..3

      const result = await service.cancelSeriesFromEvent(thirdOccurrence.id);
      expect(result.cancelled).toBe(2); // indices 2 and 3

      const { events: after } = await service.listEvents();
      const statuses = after
        .filter((e) => e.seriesId === anchor.seriesId)
        .sort((a, b) => (a.seriesIndex ?? 0) - (b.seriesIndex ?? 0))
        .map((e) => e.status);
      expect(statuses).toEqual(["active", "active", "cancelled", "cancelled"]);
    });

    it("skips an already-completed sibling instead of reviving it", async () => {
      const anchor = await createWeeklySeries();
      const { events } = await service.listEvents();
      const series = events.filter((e) => e.seriesId === anchor.seriesId).sort((a, b) => (a.seriesIndex ?? 0) - (b.seriesIndex ?? 0));
      await repo.update(series[1]!.id, { status: "completed" });

      const result = await service.cancelSeriesFromEvent(anchor.id);
      expect(result.cancelled).toBe(3); // 0, 2, 3 -- not 1, which was already completed

      const { events: after } = await service.listEvents();
      const completedOne = after.find((e) => e.id === series[1]!.id)!;
      expect(completedOne.status).toBe("completed");
    });

    it("throws when the event is not part of a recurring series", async () => {
      const created = await service.createEvent({
        name: "One-off",
        category: "Meeting",
        eventDate: "2026-01-05",
        recipients: [],
        reminders: [],
      });
      await expect(service.cancelSeriesFromEvent(created.id)).rejects.toThrow(EventValidationError);
    });
  });

  describe("duplicateEvent", () => {
    it("clones the event as a new draft with '(Copy)' appended to the name", async () => {
      const created = await service.createEvent({
        name: "Original",
        category: "Meeting",
        eventDate: "2026-12-25",
        status: "active",
        recipients: [{ type: "email", value: "a@example.com" }],
        reminders: [{ offset: "on_day" }],
      });
      const copy = await service.duplicateEvent(created.id);
      expect(copy.id).not.toBe(created.id);
      expect(copy.name).toBe("Original (Copy)");
      expect(copy.status).toBe("draft");
      expect(copy.recipients).toHaveLength(1);
      expect(copy.reminders).toHaveLength(1);
      expect(copy.reminders[0]!.status).toBe("scheduled");
    });

    it("duplicates a custom reminder in a non-UTC timezone without shifting its time (bug: double-applied the timezone conversion)", async () => {
      const created = await service.createEvent({
        name: "IST Event",
        category: "Meeting",
        eventDate: "2026-03-15",
        timezone: "Asia/Kolkata",
        recipients: [],
        reminders: [{ offset: "custom", customDateTime: "2026-03-15T09:00" }], // 9:00 AM IST == 03:30 UTC
      });
      expect(created.reminders[0]!.scheduledFor).toBe("2026-03-15T03:30:00.000Z");

      const copy = await service.duplicateEvent(created.id);
      expect(copy.reminders[0]!.scheduledFor).toBe(created.reminders[0]!.scheduledFor);
    });
  });

  describe("retryReminder", () => {
    it("resets a failed reminder back to scheduled, due immediately", async () => {
      const created = await service.createEvent({
        name: "Will Fail",
        category: "Meeting",
        eventDate: "2026-01-01",
        recipients: [],
        reminders: [{ offset: "custom", customDateTime: "2026-01-01T09:00" }],
      });
      const reminderId = created.reminders[0]!.id;
      await repo.applyReminderAttempt(reminderId, { kind: "failed", error: "boom" });

      const retried = await service.retryReminder(reminderId);
      expect(retried.status).toBe("scheduled");
      expect(retried.error).toBeNull();
      expect(retried.retryCount).toBe(0);
    });

    it("refuses to retry a reminder that isn't failed", async () => {
      const created = await service.createEvent({ name: "Still Pending", category: "Meeting", eventDate: "2026-12-25", recipients: [], reminders: [{ offset: "on_day" }] });
      await expect(service.retryReminder(created.reminders[0]!.id)).rejects.toThrow(ReminderNotRetryableError);
    });
  });

  describe("listEvents", () => {
    it("filters by category and status, and sorts by eventDate ascending", async () => {
      await service.createEvent({ name: "Later", category: "Meeting", eventDate: "2026-12-30", recipients: [], reminders: [] });
      await service.createEvent({ name: "Sooner", category: "Meeting", eventDate: "2026-12-20", recipients: [], reminders: [] });
      await service.createEvent({ name: "Other Category", category: "Festival", eventDate: "2026-12-10", recipients: [], reminders: [] });

      const { events, total } = await service.listEvents({ category: "Meeting" });
      expect(total).toBe(2);
      expect(events.map((e) => e.name)).toEqual(["Sooner", "Later"]);
    });

    it("paginates results", async () => {
      for (let i = 1; i <= 5; i++) {
        await service.createEvent({ name: `Event ${i}`, category: "Meeting", eventDate: `2026-12-${10 + i}`, recipients: [], reminders: [] });
      }
      const page1 = await service.listEvents({ page: 1, pageSize: 2 });
      const page2 = await service.listEvents({ page: 2, pageSize: 2 });
      expect(page1.total).toBe(5);
      expect(page1.events).toHaveLength(2);
      expect(page2.events).toHaveLength(2);
      expect(page1.events[0]!.id).not.toBe(page2.events[0]!.id);
    });

    it("filters by date range", async () => {
      await service.createEvent({ name: "Too Early", category: "Meeting", eventDate: "2026-01-01", recipients: [], reminders: [] });
      await service.createEvent({ name: "In Range", category: "Meeting", eventDate: "2026-06-15", recipients: [], reminders: [] });
      await service.createEvent({ name: "Too Late", category: "Meeting", eventDate: "2026-12-31", recipients: [], reminders: [] });

      const { events } = await service.listEvents({ dateFrom: "2026-03-01", dateTo: "2026-09-01" });
      expect(events.map((e) => e.name)).toEqual(["In Range"]);
    });

    it("searches description and organizer too, not just name", async () => {
      await service.createEvent({ name: "No Match Here", category: "Meeting", eventDate: "2026-12-25", organizer: "Alice Example", recipients: [], reminders: [] });
      const { events } = await service.listEvents({ search: "alice" });
      expect(events).toHaveLength(1);
    });
  });

  describe("exportEventsCsv", () => {
    it("produces a CSV header plus one row per matching event", async () => {
      await service.createEvent({ name: "Exportable, Inc.", category: "Meeting", eventDate: "2026-12-25", recipients: [], reminders: [] });
      const csv = await service.exportEventsCsv();
      const lines = csv.split("\n");
      expect(lines[0]).toContain("name");
      expect(lines).toHaveLength(2);
      expect(lines[1]).toContain('"Exportable, Inc."');
    });
  });

  describe("deleteEvent", () => {
    it("removes the event", async () => {
      const created = await service.createEvent({ name: "To Delete", category: "Meeting", eventDate: "2026-12-25", recipients: [], reminders: [] });
      await service.deleteEvent(created.id);
      expect(await service.findById(created.id)).toBeNull();
    });
  });
});
