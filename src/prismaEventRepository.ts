import type { PrismaClient, Event as PrismaEvent, EventRecipient as PrismaEventRecipient, EventReminder as PrismaEventReminder } from "@prisma/client";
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
  RecurrenceRule,
  ReminderAttemptOutcome,
  ReminderStatus,
} from "./eventTypes.js";

/** A reminder stuck "processing" longer than this is assumed crashed mid-send and becomes eligible for pickup again. */
const STUCK_PROCESSING_MS = 10 * 60 * 1000;

const DEFAULT_PAGE_SIZE = 20;

type PrismaEventWithRelations = PrismaEvent & { recipients: PrismaEventRecipient[]; reminders: PrismaEventReminder[] };

function dateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function toRecipient(row: PrismaEventRecipient): EventRecipient {
  return { id: row.id, eventId: row.eventId, type: row.type as EventRecipient["type"], value: row.value };
}

function toReminder(row: PrismaEventReminder): EventReminder {
  return {
    id: row.id,
    eventId: row.eventId,
    offset: row.offset as EventReminder["offset"],
    customDateTime: row.customDateTime ? row.customDateTime.toISOString() : null,
    enabled: row.enabled,
    scheduledFor: row.scheduledFor.toISOString(),
    status: row.status as ReminderStatus,
    channel: row.channel as EventReminder["channel"],
    retryCount: row.retryCount,
    sentAt: row.sentAt ? row.sentAt.toISOString() : null,
    error: row.error,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toRecurrenceRule(row: PrismaEvent): RecurrenceRule | null {
  if (!row.recurrenceFrequency || !row.recurrenceEndType) return null;
  return {
    frequency: row.recurrenceFrequency as RecurrenceRule["frequency"],
    interval: row.recurrenceInterval ?? 1,
    endType: row.recurrenceEndType as RecurrenceRule["endType"],
    endCount: row.recurrenceEndCount,
    endDate: row.recurrenceEndDate ? dateOnly(row.recurrenceEndDate) : null,
  };
}

function toDomain(row: PrismaEventWithRelations): Event {
  return {
    id: row.id,
    name: row.name,
    category: row.category as Event["category"],
    eventDate: dateOnly(row.eventDate),
    eventTime: row.eventTime,
    endDate: row.endDate ? dateOnly(row.endDate) : null,
    endTime: row.endTime,
    description: row.description,
    organizer: row.organizer,
    location: row.location,
    priority: row.priority as Event["priority"],
    status: row.status as Event["status"],
    timezone: row.timezone,
    createdBy: row.createdBy,
    posterTemplateId: row.posterTemplateId,
    messageTemplateId: row.messageTemplateId,
    seriesId: row.seriesId,
    seriesIndex: row.seriesIndex,
    recurrence: toRecurrenceRule(row),
    meetingUrl: row.meetingUrl,
    isAllDay: row.isAllDay,
    tags: row.tags,
    ownerId: row.ownerId,
    recipients: row.recipients.map(toRecipient),
    reminders: row.reminders.map(toReminder),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const INCLUDE = { recipients: true, reminders: true } as const;

function reminderCreateData(eventDate: string, eventTime: string | null, timezone: string, r: NewEventInput["reminders"][number]) {
  const scheduledFor = computeScheduledFor(eventDate, eventTime, timezone, r);
  return {
    offset: r.offset,
    customDateTime: r.offset === "custom" ? scheduledFor : null,
    enabled: r.enabled ?? true,
    channel: r.channel ?? "email",
    scheduledFor,
    status: "scheduled",
  };
}

/** Production implementation of EventRepository, backed by Postgres via Prisma. */
export class PrismaEventRepository implements EventRepository {
  constructor(private readonly client: PrismaClient) {}

  async create(input: NewEventInput): Promise<Event> {
    const timezone = input.timezone?.trim() || "UTC";
    const row = await this.client.event.create({
      data: {
        name: input.name,
        category: input.category,
        eventDate: new Date(`${input.eventDate}T00:00:00.000Z`),
        eventTime: input.eventTime ?? null,
        endDate: input.endDate ? new Date(`${input.endDate}T00:00:00.000Z`) : null,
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
        recurrenceFrequency: input.recurrence?.frequency ?? null,
        recurrenceInterval: input.recurrence?.interval ?? null,
        recurrenceEndType: input.recurrence?.endType ?? null,
        recurrenceEndCount: input.recurrence?.endCount ?? null,
        recurrenceEndDate: input.recurrence?.endDate ? new Date(`${input.recurrence.endDate}T00:00:00.000Z`) : null,
        meetingUrl: input.meetingUrl ?? null,
        isAllDay: input.isAllDay ?? false,
        tags: input.tags ?? [],
        ownerId: input.ownerId ?? null,
        recipients: { create: input.recipients.map((r) => ({ type: r.type, value: r.type === "all" ? "" : r.value.trim() })) },
        reminders: { create: input.reminders.map((r) => reminderCreateData(input.eventDate, input.eventTime ?? null, timezone, r)) },
      },
      include: INCLUDE,
    });
    return toDomain(row);
  }

  async update(id: string, input: EventUpdateInput): Promise<Event> {
    const existing = await this.client.event.findUnique({ where: { id }, include: INCLUDE });
    if (!existing) throw new EventNotFoundError(id);

    const eventDate = input.eventDate ?? dateOnly(existing.eventDate);
    const eventTime = input.eventTime !== undefined ? input.eventTime : existing.eventTime;
    const timezone = input.timezone?.trim() || existing.timezone;
    const scheduleChanged = eventDate !== dateOnly(existing.eventDate) || eventTime !== existing.eventTime || timezone !== existing.timezone;

    await this.client.event.update({
      where: { id },
      data: {
        name: input.name,
        category: input.category,
        eventDate: input.eventDate ? new Date(`${input.eventDate}T00:00:00.000Z`) : undefined,
        eventTime: input.eventTime !== undefined ? input.eventTime : undefined,
        endDate: input.endDate !== undefined ? (input.endDate ? new Date(`${input.endDate}T00:00:00.000Z`) : null) : undefined,
        endTime: input.endTime !== undefined ? input.endTime : undefined,
        description: input.description !== undefined ? input.description : undefined,
        organizer: input.organizer !== undefined ? input.organizer : undefined,
        location: input.location !== undefined ? input.location : undefined,
        priority: input.priority,
        status: input.status,
        timezone: input.timezone?.trim() || undefined,
        posterTemplateId: input.posterTemplateId !== undefined ? input.posterTemplateId : undefined,
        messageTemplateId: input.messageTemplateId !== undefined ? input.messageTemplateId : undefined,
        meetingUrl: input.meetingUrl !== undefined ? input.meetingUrl : undefined,
        isAllDay: input.isAllDay !== undefined ? input.isAllDay : undefined,
        tags: input.tags !== undefined ? input.tags : undefined,
        ownerId: input.ownerId !== undefined ? input.ownerId : undefined,
        ...(input.recipients
          ? {
              recipients: {
                deleteMany: {},
                create: input.recipients.map((r) => ({ type: r.type, value: r.type === "all" ? "" : r.value.trim() })),
              },
            }
          : {}),
      },
    });

    if (input.reminders) {
      // Diff against what's submitted (matched by id) instead of blindly
      // replacing everything -- an edit that doesn't actually touch a given
      // reminder leaves its id/status/sentAt/scheduledFor untouched, so an
      // already-"sent" reminder never gets silently revived. See bug report.
      const plan = diffReminders(existing.reminders.map(toReminder), input.reminders, eventDate, eventTime, timezone);

      if (plan.toCreate.length > 0) {
        await this.client.eventReminder.createMany({
          data: plan.toCreate.map((spec) => ({
            eventId: id,
            offset: spec.offset,
            customDateTime: spec.customDateTime,
            enabled: spec.enabled,
            channel: spec.channel,
            scheduledFor: spec.scheduledFor,
            status: "scheduled",
          })),
        });
      }
      for (const u of plan.toUpdate) {
        await this.client.eventReminder.update({
          where: { id: u.id },
          data: u.reschedule
            ? {
                enabled: u.enabled,
                channel: u.channel,
                scheduledFor: u.reschedule.scheduledFor,
                customDateTime: u.reschedule.customDateTime,
                status: "scheduled",
                retryCount: 0,
                sentAt: null,
                error: null,
              }
            : { enabled: u.enabled, channel: u.channel },
        });
      }
      if (plan.toDeleteIds.length > 0) {
        await this.client.eventReminder.deleteMany({ where: { id: { in: plan.toDeleteIds } } });
      }
    } else if (scheduleChanged) {
      // Same reschedule rule as InMemoryEventRepository.update: shift every
      // still-pending offset-based reminder to track the event's new
      // date/time; leave sent/failed and "custom" (fixed-point) reminders alone.
      for (const r of existing.reminders) {
        if (r.offset === "custom" || r.status !== "scheduled") continue;
        await this.client.eventReminder.update({
          where: { id: r.id },
          data: { scheduledFor: computeScheduledFor(eventDate, eventTime, timezone, { offset: r.offset as EventReminder["offset"] }) },
        });
      }
    }

    const refreshed = await this.client.event.findUniqueOrThrow({ where: { id }, include: INCLUDE });
    return toDomain(refreshed);
  }

  async findById(id: string): Promise<Event | null> {
    const row = await this.client.event.findUnique({ where: { id }, include: INCLUDE });
    return row ? toDomain(row) : null;
  }

  async list(filters?: EventListFilters): Promise<EventListResult> {
    const where = {
      category: filters?.category || undefined,
      status: filters?.status || undefined,
      ...(filters?.search
        ? {
            OR: [
              { name: { contains: filters.search, mode: "insensitive" as const } },
              { description: { contains: filters.search, mode: "insensitive" as const } },
              { organizer: { contains: filters.search, mode: "insensitive" as const } },
            ],
          }
        : {}),
      ...(filters?.dateFrom || filters?.dateTo
        ? {
            eventDate: {
              gte: filters?.dateFrom ? new Date(`${filters.dateFrom}T00:00:00.000Z`) : undefined,
              lte: filters?.dateTo ? new Date(`${filters.dateTo}T23:59:59.999Z`) : undefined,
            },
          }
        : {}),
    };

    const sortBy = filters?.sortBy ?? "eventDate";
    const sortDir = filters?.sortDir ?? "asc";
    const pageSize = filters?.pageSize ?? DEFAULT_PAGE_SIZE;
    const page = filters?.page ?? 1;
    const isPaginated = Boolean(filters?.page || filters?.pageSize);

    const [rows, total] = await Promise.all([
      this.client.event.findMany({
        where,
        include: INCLUDE,
        orderBy: { [sortBy]: sortDir },
        ...(isPaginated ? { skip: (page - 1) * pageSize, take: pageSize } : {}),
      }),
      this.client.event.count({ where }),
    ]);
    return { events: rows.map(toDomain), total };
  }

  async delete(id: string): Promise<void> {
    await this.client.event.delete({ where: { id } });
  }

  async cancelEvent(id: string): Promise<Event> {
    const existing = await this.client.event.findUnique({ where: { id } });
    if (!existing) throw new EventNotFoundError(id);

    await this.client.$transaction([
      this.client.event.update({ where: { id }, data: { status: "cancelled" } }),
      this.client.eventReminder.updateMany({
        where: { eventId: id, status: { in: ["scheduled", "processing"] } },
        data: { status: "cancelled" },
      }),
    ]);

    const refreshed = await this.client.event.findUniqueOrThrow({ where: { id }, include: INCLUDE });
    return toDomain(refreshed);
  }

  async duplicate(id: string, nameOverride: string): Promise<Event> {
    const existing = await this.client.event.findUnique({ where: { id }, include: INCLUDE });
    if (!existing) throw new EventNotFoundError(id);

    return this.create({
      name: nameOverride,
      category: existing.category as Event["category"],
      eventDate: dateOnly(existing.eventDate),
      eventTime: existing.eventTime,
      endDate: existing.endDate ? dateOnly(existing.endDate) : null,
      endTime: existing.endTime,
      description: existing.description,
      organizer: existing.organizer,
      location: existing.location,
      priority: existing.priority as Event["priority"],
      status: "draft",
      timezone: existing.timezone,
      posterTemplateId: existing.posterTemplateId,
      messageTemplateId: existing.messageTemplateId,
      meetingUrl: existing.meetingUrl,
      isAllDay: existing.isAllDay,
      tags: existing.tags,
      ownerId: existing.ownerId,
      recipients: existing.recipients.map((r) => ({ type: r.type as EventRecipient["type"], value: r.value })),
      reminders: existing.reminders.map((r) => ({
        offset: r.offset as EventReminder["offset"],
        // Re-expressed as a wall-clock string in the event's own timezone,
        // not passed through as the raw already-UTC instant -- otherwise
        // computeScheduledFor's "custom" branch would apply the timezone
        // conversion a second time and shift the duplicate's reminder time.
        // See bug report.
        customDateTime: r.offset === "custom" && r.customDateTime ? utcInstantToZonedWallClock(r.customDateTime, existing.timezone) : null,
        enabled: r.enabled,
        channel: r.channel as EventReminder["channel"],
      })),
    });
  }

  async listSeriesFrom(seriesId: string, fromIndex: number): Promise<Event[]> {
    const rows = await this.client.event.findMany({
      where: { seriesId, seriesIndex: { gte: fromIndex } },
      include: INCLUDE,
      orderBy: { seriesIndex: "asc" },
    });
    return rows.map(toDomain);
  }

  async listAllTags(): Promise<string[]> {
    const rows = await this.client.event.findMany({ select: { tags: true }, where: { tags: { isEmpty: false } } });
    const all = new Set<string>();
    for (const row of rows) for (const tag of row.tags) all.add(tag);
    return Array.from(all).sort((a, b) => a.localeCompare(b));
  }

  async retryReminder(reminderId: string): Promise<EventReminder> {
    const reminder = await this.client.eventReminder.findUnique({ where: { id: reminderId } });
    if (!reminder) throw new ReminderNotFoundError(reminderId);
    if (reminder.status !== "failed") throw new ReminderNotRetryableError(reminderId, reminder.status);

    const updated = await this.client.eventReminder.update({
      where: { id: reminderId },
      data: { status: "scheduled", scheduledFor: new Date(), retryCount: 0, error: null },
    });
    return toReminder(updated);
  }

  async findDueReminders(now: Date): Promise<DueReminder[]> {
    const rows = await this.client.eventReminder.findMany({
      where: {
        enabled: true,
        event: { status: "active" },
        OR: [
          { status: "scheduled", scheduledFor: { lte: now } },
          { status: "processing", updatedAt: { lte: new Date(now.getTime() - STUCK_PROCESSING_MS) } },
        ],
      },
      include: { event: { include: INCLUDE } },
    });
    return rows.map((row) => ({ reminder: toReminder(row), event: toDomain(row.event) }));
  }

  async markReminderProcessing(reminderId: string): Promise<void> {
    await this.client.eventReminder.update({ where: { id: reminderId }, data: { status: "processing" } });
  }

  async applyReminderAttempt(reminderId: string, outcome: ReminderAttemptOutcome): Promise<void> {
    if (outcome.kind === "sent") {
      await this.client.eventReminder.update({
        where: { id: reminderId },
        data: { status: "sent", sentAt: new Date(), error: null },
      });
    } else if (outcome.kind === "retry") {
      await this.client.eventReminder.update({
        where: { id: reminderId },
        data: { status: "scheduled", scheduledFor: outcome.nextScheduledFor, retryCount: outcome.retryCount, error: outcome.error },
      });
    } else {
      await this.client.eventReminder.update({
        where: { id: reminderId },
        data: { status: "failed", error: outcome.error },
      });
    }
  }
}
