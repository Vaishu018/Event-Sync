import { randomUUID } from "node:crypto";
import { EventNotFoundError, EventRepository, ReminderNotFoundError, ReminderNotRetryableError } from "./eventRepository.js";
import { computeScheduledFor, diffReminders, utcInstantToZonedWallClock } from "./eventReminders.js";
import {
  DueReminder,
  Event,
  EventListFilters,
  EventListResult,
  EventRecipient,
  EventReminder,
  EventUpdateInput,
  NewEventInput,
  ReminderAttemptOutcome,
} from "./eventTypes.js";

/** A reminder stuck "processing" longer than this is assumed crashed mid-send and becomes eligible for pickup again. */
const STUCK_PROCESSING_MS = 10 * 60 * 1000;

const DEFAULT_PAGE_SIZE = 20;

export class InMemoryEventRepository implements EventRepository {
  private events = new Map<string, Event>();

  private buildRecipients(eventId: string, input: NewEventInput["recipients"]): EventRecipient[] {
    return input.map((r) => ({ id: randomUUID(), eventId, type: r.type, value: r.type === "all" ? "" : r.value.trim() }));
  }

  private buildReminders(eventId: string, eventDate: string, eventTime: string | null, timezone: string, input: NewEventInput["reminders"]): EventReminder[] {
    const now = new Date().toISOString();
    return input.map((r) => {
      const scheduledFor = computeScheduledFor(eventDate, eventTime, timezone, r);
      return {
        id: randomUUID(),
        eventId,
        offset: r.offset,
        // Always derived from the same computation as scheduledFor (not the
        // raw input string) so a custom reminder's displayed time can never
        // drift from its actual fire time -- see bug report.
        customDateTime: r.offset === "custom" ? scheduledFor.toISOString() : null,
        enabled: r.enabled ?? true,
        scheduledFor: scheduledFor.toISOString(),
        status: "scheduled",
        channel: r.channel ?? "email",
        retryCount: 0,
        sentAt: null,
        error: null,
        updatedAt: now,
      };
    });
  }

  async create(input: NewEventInput): Promise<Event> {
    const id = randomUUID();
    const now = new Date().toISOString();
    const timezone = input.timezone?.trim() || "UTC";
    const event: Event = {
      id,
      name: input.name,
      category: input.category,
      eventDate: input.eventDate,
      eventTime: input.eventTime ?? null,
      endDate: input.endDate ?? null,
      endTime: input.endTime ?? null,
      description: input.description ?? null,
      organizer: input.organizer ?? null,
      location: input.location ?? null,
      priority: input.priority ?? "normal",
      status: input.status ?? "draft",
      timezone,
      createdBy: input.createdBy ?? null,
      posterTemplateId: input.posterTemplateId ?? null,
      messageTemplateId: input.messageTemplateId ?? null,
      seriesId: input.seriesId ?? null,
      seriesIndex: input.seriesIndex ?? null,
      recurrence: input.recurrence ?? null,
      meetingUrl: input.meetingUrl ?? null,
      isAllDay: input.isAllDay ?? false,
      tags: input.tags ?? [],
      ownerId: input.ownerId ?? null,
      recipients: this.buildRecipients(id, input.recipients),
      reminders: this.buildReminders(id, input.eventDate, input.eventTime ?? null, timezone, input.reminders),
      createdAt: now,
      updatedAt: now,
    };
    this.events.set(id, event);
    return event;
  }

  async update(id: string, input: EventUpdateInput): Promise<Event> {
    const existing = this.events.get(id);
    if (!existing) throw new EventNotFoundError(id);

    const eventDate = input.eventDate ?? existing.eventDate;
    const eventTime = input.eventTime !== undefined ? input.eventTime : existing.eventTime;
    const timezone = input.timezone?.trim() || existing.timezone;
    const scheduleChanged = eventDate !== existing.eventDate || eventTime !== existing.eventTime || timezone !== existing.timezone;

    let reminders: EventReminder[];
    if (input.reminders) {
      // Diff against what's submitted (matched by id) instead of blindly
      // replacing everything -- an edit that doesn't actually touch a given
      // reminder leaves its id/status/sentAt/scheduledFor untouched, so an
      // already-"sent" reminder never gets silently revived. See bug report.
      const plan = diffReminders(existing.reminders, input.reminders, eventDate, eventTime, timezone);
      const now = new Date().toISOString();
      const created: EventReminder[] = plan.toCreate.map((spec) => ({
        id: randomUUID(),
        eventId: id,
        offset: spec.offset,
        customDateTime: spec.customDateTime ? spec.customDateTime.toISOString() : null,
        enabled: spec.enabled,
        channel: spec.channel,
        retryCount: 0,
        scheduledFor: spec.scheduledFor.toISOString(),
        status: "scheduled",
        sentAt: null,
        error: null,
        updatedAt: now,
      }));
      const updateById = new Map(plan.toUpdate.map((u) => [u.id, u]));
      const kept = existing.reminders
        .filter((r) => !plan.toDeleteIds.includes(r.id))
        .map((r) => {
          const u = updateById.get(r.id);
          if (!u) return r;
          if (!u.reschedule) return { ...r, enabled: u.enabled, channel: u.channel, updatedAt: now };
          return {
            ...r,
            enabled: u.enabled,
            channel: u.channel,
            scheduledFor: u.reschedule.scheduledFor.toISOString(),
            customDateTime: u.reschedule.customDateTime ? u.reschedule.customDateTime.toISOString() : null,
            status: "scheduled" as const,
            retryCount: 0,
            sentAt: null,
            error: null,
            updatedAt: now,
          };
        });
      reminders = [...kept, ...created];
    } else if (scheduleChanged) {
      // The event's own date/time moved but reminders weren't resubmitted --
      // reschedule every still-pending offset-based reminder to match (a
      // "1 day before" reminder must track the event, not its old date).
      // Already-sent/failed reminders and absolute "custom" ones are left
      // alone: a custom reminder is a fixed point in time the user chose
      // directly, not derived from the event date.
      reminders = existing.reminders.map((r) =>
        r.offset === "custom" || r.status !== "scheduled"
          ? r
          : { ...r, scheduledFor: computeScheduledFor(eventDate, eventTime, timezone, r).toISOString(), updatedAt: new Date().toISOString() }
      );
    } else {
      reminders = existing.reminders;
    }

    const updated: Event = {
      ...existing,
      name: input.name ?? existing.name,
      category: input.category ?? existing.category,
      eventDate,
      eventTime,
      endDate: input.endDate !== undefined ? input.endDate : existing.endDate,
      endTime: input.endTime !== undefined ? input.endTime : existing.endTime,
      description: input.description !== undefined ? input.description : existing.description,
      organizer: input.organizer !== undefined ? input.organizer : existing.organizer,
      location: input.location !== undefined ? input.location : existing.location,
      priority: input.priority ?? existing.priority,
      status: input.status ?? existing.status,
      timezone,
      posterTemplateId: input.posterTemplateId !== undefined ? input.posterTemplateId : existing.posterTemplateId,
      messageTemplateId: input.messageTemplateId !== undefined ? input.messageTemplateId : existing.messageTemplateId,
      meetingUrl: input.meetingUrl !== undefined ? input.meetingUrl : existing.meetingUrl,
      isAllDay: input.isAllDay !== undefined ? input.isAllDay : existing.isAllDay,
      tags: input.tags !== undefined ? input.tags : existing.tags,
      ownerId: input.ownerId !== undefined ? input.ownerId : existing.ownerId,
      recipients: input.recipients ? this.buildRecipients(id, input.recipients) : existing.recipients,
      reminders,
      updatedAt: new Date().toISOString(),
    };
    this.events.set(id, updated);
    return updated;
  }

  async findById(id: string): Promise<Event | null> {
    return this.events.get(id) ?? null;
  }

  async list(filters?: EventListFilters): Promise<EventListResult> {
    let all = Array.from(this.events.values());
    if (filters?.category) all = all.filter((e) => e.category === filters.category);
    if (filters?.status) all = all.filter((e) => e.status === filters.status);
    if (filters?.search) {
      const needle = filters.search.toLowerCase();
      all = all.filter(
        (e) =>
          e.name.toLowerCase().includes(needle) ||
          (e.description ?? "").toLowerCase().includes(needle) ||
          (e.organizer ?? "").toLowerCase().includes(needle)
      );
    }
    if (filters?.dateFrom) all = all.filter((e) => e.eventDate >= filters.dateFrom!);
    if (filters?.dateTo) all = all.filter((e) => e.eventDate <= filters.dateTo!);

    const sortBy = filters?.sortBy ?? "eventDate";
    const sortDir = filters?.sortDir ?? "asc";
    all.sort((a, b) => {
      const av = sortBy === "name" ? a.name.toLowerCase() : a[sortBy];
      const bv = sortBy === "name" ? b.name.toLowerCase() : b[sortBy];
      const cmp = av < bv ? -1 : av > bv ? 1 : 0;
      return sortDir === "desc" ? -cmp : cmp;
    });

    const total = all.length;
    const pageSize = filters?.pageSize ?? DEFAULT_PAGE_SIZE;
    const page = filters?.page ?? 1;
    const start = (page - 1) * pageSize;
    const events = filters?.page || filters?.pageSize ? all.slice(start, start + pageSize) : all;
    return { events, total };
  }

  async delete(id: string): Promise<void> {
    this.events.delete(id);
  }

  async cancelEvent(id: string): Promise<Event> {
    const existing = this.events.get(id);
    if (!existing) throw new EventNotFoundError(id);
    const now = new Date().toISOString();
    const updated: Event = {
      ...existing,
      status: "cancelled",
      reminders: existing.reminders.map((r) =>
        r.status === "scheduled" || r.status === "processing" ? { ...r, status: "cancelled" as const, updatedAt: now } : r
      ),
      updatedAt: now,
    };
    this.events.set(id, updated);
    return updated;
  }

  async duplicate(id: string, nameOverride: string): Promise<Event> {
    const existing = this.events.get(id);
    if (!existing) throw new EventNotFoundError(id);
    return this.create({
      name: nameOverride,
      category: existing.category,
      eventDate: existing.eventDate,
      eventTime: existing.eventTime,
      endDate: existing.endDate,
      endTime: existing.endTime,
      description: existing.description,
      organizer: existing.organizer,
      location: existing.location,
      priority: existing.priority,
      status: "draft",
      timezone: existing.timezone,
      posterTemplateId: existing.posterTemplateId,
      messageTemplateId: existing.messageTemplateId,
      meetingUrl: existing.meetingUrl,
      isAllDay: existing.isAllDay,
      tags: existing.tags,
      ownerId: existing.ownerId,
      recipients: existing.recipients.map((r) => ({ type: r.type, value: r.value })),
      reminders: existing.reminders.map((r) => ({
        offset: r.offset,
        // Re-expressed as a wall-clock string in the event's own timezone,
        // not passed through as the raw already-UTC instant -- otherwise
        // computeScheduledFor's "custom" branch would apply the timezone
        // conversion a second time and shift the duplicate's reminder time.
        // See bug report.
        customDateTime: r.offset === "custom" && r.customDateTime ? utcInstantToZonedWallClock(new Date(r.customDateTime), existing.timezone) : null,
        enabled: r.enabled,
        channel: r.channel,
      })),
    });
  }

  async listSeriesFrom(seriesId: string, fromIndex: number): Promise<Event[]> {
    return Array.from(this.events.values())
      .filter((e) => e.seriesId === seriesId && e.seriesIndex !== null && e.seriesIndex >= fromIndex)
      .sort((a, b) => (a.seriesIndex ?? 0) - (b.seriesIndex ?? 0));
  }

  async listAllTags(): Promise<string[]> {
    const all = new Set<string>();
    for (const event of this.events.values()) {
      for (const tag of event.tags) all.add(tag);
    }
    return Array.from(all).sort((a, b) => a.localeCompare(b));
  }

  async retryReminder(reminderId: string): Promise<EventReminder> {
    for (const event of this.events.values()) {
      const index = event.reminders.findIndex((r) => r.id === reminderId);
      if (index === -1) continue;
      const reminder = event.reminders[index]!;
      if (reminder.status !== "failed") throw new ReminderNotRetryableError(reminderId, reminder.status);
      const updated: EventReminder = {
        ...reminder,
        status: "scheduled",
        scheduledFor: new Date().toISOString(),
        retryCount: 0,
        error: null,
        updatedAt: new Date().toISOString(),
      };
      event.reminders[index] = updated;
      return updated;
    }
    throw new ReminderNotFoundError(reminderId);
  }

  async findDueReminders(now: Date): Promise<DueReminder[]> {
    const due: DueReminder[] = [];
    for (const event of this.events.values()) {
      if (event.status !== "active") continue;
      for (const reminder of event.reminders) {
        if (!reminder.enabled) continue;
        const isDueScheduled = reminder.status === "scheduled" && new Date(reminder.scheduledFor).getTime() <= now.getTime();
        const isStuckProcessing = reminder.status === "processing" && now.getTime() - new Date(reminder.updatedAt).getTime() > STUCK_PROCESSING_MS;
        if (isDueScheduled || isStuckProcessing) due.push({ reminder, event });
      }
    }
    return due;
  }

  async markReminderProcessing(reminderId: string): Promise<void> {
    for (const event of this.events.values()) {
      const reminder = event.reminders.find((r) => r.id === reminderId);
      if (!reminder) continue;
      reminder.status = "processing";
      reminder.updatedAt = new Date().toISOString();
      return;
    }
  }

  async applyReminderAttempt(reminderId: string, outcome: ReminderAttemptOutcome): Promise<void> {
    for (const event of this.events.values()) {
      const reminder = event.reminders.find((r) => r.id === reminderId);
      if (!reminder) continue;
      const now = new Date().toISOString();
      if (outcome.kind === "sent") {
        reminder.status = "sent";
        reminder.sentAt = now;
        reminder.error = null;
      } else if (outcome.kind === "retry") {
        reminder.status = "scheduled";
        reminder.scheduledFor = outcome.nextScheduledFor.toISOString();
        reminder.retryCount = outcome.retryCount;
        reminder.error = outcome.error;
      } else {
        reminder.status = "failed";
        reminder.error = outcome.error;
      }
      reminder.updatedAt = now;
      return;
    }
  }

  /** Test helper: clears all state between tests. */
  clear(): void {
    this.events.clear();
  }
}
