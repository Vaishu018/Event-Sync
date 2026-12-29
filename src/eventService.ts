import { parse } from "csv-parse/sync";
import { randomUUID } from "node:crypto";
import { EventNotFoundError, EventRepository } from "./eventRepository.js";
import { addDays, daysBetween, generateOccurrenceDates } from "./recurrence.js";
import {
  Event,
  EventImportResult,
  EventListFilters,
  EventListResult,
  EventRecipientInput,
  EventReminder,
  EventReminderInput,
  EventUpdateInput,
  NewEventInput,
} from "./eventTypes.js";
import { validateDateRange, validateEventInput, validateEventUpdateInput, validateReminderTiming } from "./validation.js";

export class EventValidationError extends Error {
  constructor(public readonly errors: string[]) {
    super(`Invalid event input: ${errors.join("; ")}`);
    this.name = "EventValidationError";
  }
}

const CSV_HEADERS = [
  "id",
  "name",
  "category",
  "eventDate",
  "eventTime",
  "endDate",
  "endTime",
  "status",
  "priority",
  "organizer",
  "location",
  "recipientCount",
  "reminderCount",
  "createdAt",
] as const;

function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function eventToCsvRow(event: Event): string {
  const values = [
    event.id,
    event.name,
    event.category,
    event.eventDate,
    event.eventTime ?? "",
    event.endDate ?? "",
    event.endTime ?? "",
    event.status,
    event.priority,
    event.organizer ?? "",
    event.location ?? "",
    String(event.recipients.length),
    String(event.reminders.length),
    event.createdAt,
  ];
  return values.map(csvEscape).join(",");
}

export class EventService {
  constructor(private readonly repo: EventRepository) {}

  async createEvent(input: NewEventInput): Promise<Event> {
    const normalized: NewEventInput = {
      ...input,
      timezone: input.timezone?.trim() || "UTC",
      recipients: input.recipients ?? [],
      reminders: input.reminders ?? [],
      priority: input.priority ?? "normal",
      status: input.status ?? "draft",
      // An all-day event has no time of day by definition -- forced here
      // (not just trusted from the form) so a sub-hour reminder can never
      // end up silently attached to an event with no time to offset from.
      eventTime: input.isAllDay ? null : input.eventTime,
    };
    const errors = validateEventInput(normalized);
    if (errors.length > 0) throw new EventValidationError(errors);

    validateReminderTiming(normalized.reminders, normalized.eventTime, errors);
    validateDateRange(normalized.eventDate, normalized.eventTime, normalized.endDate, normalized.endTime, errors);
    if (errors.length > 0) throw new EventValidationError(errors);

    if (normalized.status === "active") {
      this.assertPublishable(normalized.recipients, errors);
      if (errors.length > 0) throw new EventValidationError(errors);
    }

    if (!normalized.recurrence) return this.repo.create(normalized);
    return this.createRecurringSeries(normalized);
  }

  /**
   * Materializes every occurrence of a recurring event as its own real Event
   * row (sharing a seriesId), instead of a single "virtual" event expanded on
   * the fly -- this lets every existing per-occurrence feature (reminders,
   * cancel, retry, in-app notifications, approvals) keep working unchanged,
   * since each occurrence is just a normal event. Capped at
   * MAX_GENERATED_OCCURRENCES (see recurrence.ts) -- there's no background
   * job yet to keep topping up a "never"-ending series once those run out.
   *
   * A reminder with a fixed "custom" date/time is kept on the first
   * occurrence (the user picked it on purpose) but dropped from every later
   * one -- an absolute point in time doesn't make sense to replay weekly.
   */
  private async createRecurringSeries(normalized: NewEventInput): Promise<Event> {
    // Normalized once here so every occurrence (in-memory or Prisma-backed)
    // stores the exact same shape -- an absent endCount/endDate is always an
    // explicit null, never a missing key, regardless of what the caller omitted.
    const rule: NonNullable<NewEventInput["recurrence"]> = {
      frequency: normalized.recurrence!.frequency,
      interval: normalized.recurrence!.interval,
      endType: normalized.recurrence!.endType,
      endCount: normalized.recurrence!.endCount ?? null,
      endDate: normalized.recurrence!.endDate ?? null,
    };
    const seriesId = randomUUID();
    const occurrenceDates = generateOccurrenceDates(normalized.eventDate, rule);
    const durationDays = normalized.endDate ? daysBetween(normalized.eventDate, normalized.endDate) : null;
    const remindersForLaterOccurrences: EventReminderInput[] = normalized.reminders.filter((r) => r.offset !== "custom");

    let anchor: Event | undefined;
    for (let index = 0; index < occurrenceDates.length; index++) {
      const eventDate = occurrenceDates[index]!;
      const created = await this.repo.create({
        ...normalized,
        eventDate,
        endDate: durationDays !== null ? addDays(eventDate, durationDays) : null,
        reminders: index === 0 ? normalized.reminders : remindersForLaterOccurrences,
        recurrence: rule,
        seriesId,
        seriesIndex: index,
      });
      if (index === 0) anchor = created;
    }
    return anchor!;
  }

  async updateEvent(id: string, input: EventUpdateInput): Promise<Event> {
    const errors = validateEventUpdateInput(input);
    if (errors.length > 0) throw new EventValidationError(errors);

    const existing = await this.repo.findById(id);
    if (!existing) throw new EventNotFoundError(id);

    // Cross-field checks need the EFFECTIVE values, not the raw partial
    // input -- an update that omits a field means "leave it as it already
    // is", not "it's unset". Re-resolving against the persisted record here
    // (instead of inside validateEventUpdateInput, which only ever sees
    // this one request's payload) is what makes e.g. adding a sub-hour
    // reminder to an event that already has a time set actually work,
    // instead of being misread as "no time set". See bug report.
    const effectiveIsAllDay = input.isAllDay !== undefined ? input.isAllDay : existing.isAllDay;
    // Same forcing rule as createEvent: an all-day event has no time of day,
    // regardless of what the request happened to send for eventTime.
    const normalizedInput: EventUpdateInput = effectiveIsAllDay ? { ...input, eventTime: null } : input;

    const effectiveEventDate = normalizedInput.eventDate ?? existing.eventDate;
    const effectiveEventTime = normalizedInput.eventTime !== undefined ? normalizedInput.eventTime : existing.eventTime;
    const effectiveEndDate = normalizedInput.endDate !== undefined ? normalizedInput.endDate : existing.endDate;
    const effectiveEndTime = normalizedInput.endTime !== undefined ? normalizedInput.endTime : existing.endTime;

    if (normalizedInput.reminders) {
      validateReminderTiming(normalizedInput.reminders, effectiveEventTime, errors);
    }
    validateDateRange(effectiveEventDate, effectiveEventTime, effectiveEndDate, effectiveEndTime, errors);
    if (errors.length > 0) throw new EventValidationError(errors);

    if (normalizedInput.status === "active") {
      const recipients = normalizedInput.recipients ?? existing.recipients.map((r) => ({ type: r.type, value: r.value }));
      this.assertPublishable(recipients, errors);
      if (errors.length > 0) throw new EventValidationError(errors);
    }

    return this.repo.update(id, normalizedInput);
  }

  /** Every distinct tag used across any event, for the tag-input's autocomplete suggestions. */
  async listAllTags(): Promise<string[]> {
    return this.repo.listAllTags();
  }

  async deleteEvent(id: string): Promise<void> {
    return this.repo.delete(id);
  }

  /** Cancels the event (status -> "cancelled") and every still-pending reminder belonging to it. */
  async cancelEvent(id: string): Promise<Event> {
    return this.repo.cancelEvent(id);
  }

  /**
   * Cancels this occurrence and every later occurrence in the same recurring
   * series (by seriesIndex), leaving earlier/past occurrences untouched.
   * Already-completed or already-cancelled siblings are skipped rather than
   * re-cancelled, so a past occurrence's history is never disturbed.
   */
  async cancelSeriesFromEvent(id: string): Promise<{ cancelled: number }> {
    const existing = await this.repo.findById(id);
    if (!existing) throw new EventNotFoundError(id);
    if (existing.seriesId === null || existing.seriesIndex === null) {
      throw new EventValidationError(["This event is not part of a recurring series"]);
    }

    const siblings = await this.repo.listSeriesFrom(existing.seriesId, existing.seriesIndex);
    let cancelled = 0;
    for (const sibling of siblings) {
      if (sibling.status === "cancelled" || sibling.status === "completed") continue;
      await this.repo.cancelEvent(sibling.id);
      cancelled++;
    }
    return { cancelled };
  }

  /** Clones an event as a new draft (so it always needs a conscious re-publish, never silently reactivates). */
  async duplicateEvent(id: string): Promise<Event> {
    const existing = await this.repo.findById(id);
    if (!existing) throw new EventNotFoundError(id);
    return this.repo.duplicate(id, `${existing.name} (Copy)`);
  }

  /** Manually retries a terminally-failed reminder, due immediately, without creating a duplicate successful delivery (it's still the same reminder row). */
  async retryReminder(reminderId: string): Promise<EventReminder> {
    return this.repo.retryReminder(reminderId);
  }

  async findById(id: string): Promise<Event | null> {
    return this.repo.findById(id);
  }

  async listEvents(filters?: EventListFilters): Promise<EventListResult> {
    return this.repo.list(filters);
  }

  /** CSV text of every event matching `filters` (ignores pagination -- export is always the full filtered set). */
  async exportEventsCsv(filters?: Omit<EventListFilters, "page" | "pageSize">): Promise<string> {
    const { events } = await this.repo.list({ ...filters, page: undefined, pageSize: undefined });
    const lines = [CSV_HEADERS.join(","), ...events.map(eventToCsvRow)];
    return lines.join("\n");
  }

  /** Publishing (status -> "active") requires at least one recipient, or its reminders would fire to nobody. */
  private assertPublishable(recipients: EventRecipientInput[], errors: string[]): void {
    if (recipients.length === 0) {
      errors.push("At least one recipient is required to activate/publish an event");
    }
  }

  /**
   * Bulk-imports events from CSV text, one row per event (recognized columns: name/title,
   * category, eventDate/date, eventTime/time, endDate, endTime, description, location,
   * organizer, priority, status, isAllDay/allDay, meetingUrl -- see EVENT_FIELD_ALIASES).
   * Each row goes through the exact same createEvent() a manual "Create Event" uses, so
   * it gets the same validation and defaults (status -> "draft", priority -> "normal");
   * a bad row is reported in `failed` without aborting the rest of the batch. Attendees,
   * reminders, and recurrence aren't importable this way -- they're multi-valued/nested
   * and don't fit a flat CSV row; add those afterward via Edit if needed.
   */
  async importFromCsv(csvText: string): Promise<EventImportResult> {
    const rows: Record<string, string>[] = parse(csvText, { columns: true, skip_empty_lines: true, trim: true });
    const result: EventImportResult = { created: [], failed: [] };

    for (let i = 0; i < rows.length; i++) {
      const raw = rows[i]!;
      const input = normalizeEventImportRow(raw);
      try {
        const created = await this.createEvent(input as NewEventInput);
        result.created.push(created);
      } catch (err) {
        const errors = err instanceof EventValidationError ? err.errors : [err instanceof Error ? err.message : String(err)];
        result.failed.push({ row: i + 1, input: raw, errors });
      }
    }

    return result;
  }
}

/** Recognized import column headers, normalized (lowercased, non-alphanumerics stripped) to the NewEventInput field they map to. */
const EVENT_FIELD_ALIASES: Record<string, keyof NewEventInput> = {
  name: "name",
  title: "name",
  eventname: "name",
  category: "category",
  eventdate: "eventDate",
  date: "eventDate",
  eventtime: "eventTime",
  time: "eventTime",
  enddate: "endDate",
  endtime: "endTime",
  description: "description",
  organizer: "organizer",
  location: "location",
  priority: "priority",
  status: "status",
  allday: "isAllDay",
  isallday: "isAllDay",
  meetingurl: "meetingUrl",
  meetinglink: "meetingUrl",
};

function normalizeEventImportHeader(header: string): string {
  return header.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

function parseImportBoolean(value: string): boolean {
  return ["true", "yes", "1"].includes(value.trim().toLowerCase());
}

/** Maps a raw imported row (arbitrary/human-friendly headers) onto NewEventInput fields. */
function normalizeEventImportRow(raw: Record<string, string>): Partial<NewEventInput> {
  const input: Partial<NewEventInput> = {};
  for (const [header, value] of Object.entries(raw)) {
    const field = EVENT_FIELD_ALIASES[normalizeEventImportHeader(header)];
    if (!field || value === undefined || value === null || value.trim() === "") continue;
    if (field === "isAllDay") {
      input.isAllDay = parseImportBoolean(value);
    } else {
      (input as Record<string, string>)[field] = value.trim();
    }
  }
  return input;
}
