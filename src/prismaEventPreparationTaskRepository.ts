import type { EventPreparationTask as PrismaEventPreparationTask, PrismaClient } from "@prisma/client";
import { EventPreparationTaskNotFoundError, EventPreparationTaskRepository } from "./eventPreparationTaskRepository.js";
import { EventPreparationTask, EventPreparationTaskUpdateInput, NewEventPreparationTaskInput } from "./eventTypes.js";

function dateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function toDomain(row: PrismaEventPreparationTask): EventPreparationTask {
  return {
    id: row.id,
    eventId: row.eventId,
    title: row.title,
    description: row.description,
    assigneeId: row.assigneeId,
    dueDate: dateOnly(row.dueDate),
    dueTime: row.dueTime,
    status: row.status as EventPreparationTask["status"],
    reminderOffsetMinutes: row.reminderOffsetMinutes,
    reminderScheduledFor: row.reminderScheduledFor ? row.reminderScheduledFor.toISOString() : null,
    reminderSentAt: row.reminderSentAt ? row.reminderSentAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Production implementation of EventPreparationTaskRepository, backed by Postgres via Prisma. */
export class PrismaEventPreparationTaskRepository implements EventPreparationTaskRepository {
  constructor(private readonly client: PrismaClient) {}

  async create(eventId: string, input: NewEventPreparationTaskInput, reminderScheduledFor: Date | null): Promise<EventPreparationTask> {
    const row = await this.client.eventPreparationTask.create({
      data: {
        eventId,
        title: input.title,
        description: input.description ?? null,
        assigneeId: input.assigneeId ?? null,
        dueDate: new Date(`${input.dueDate}T00:00:00.000Z`),
        dueTime: input.dueTime ?? null,
        status: input.status ?? "pending",
        reminderOffsetMinutes: input.reminderOffsetMinutes ?? null,
        reminderScheduledFor,
      },
    });
    return toDomain(row);
  }

  async update(id: string, input: EventPreparationTaskUpdateInput, reminderScheduledFor?: Date | null): Promise<EventPreparationTask> {
    const existing = await this.client.eventPreparationTask.findUnique({ where: { id } });
    if (!existing) throw new EventPreparationTaskNotFoundError(id);
    const row = await this.client.eventPreparationTask.update({
      where: { id },
      data: {
        title: input.title,
        description: input.description !== undefined ? input.description : undefined,
        assigneeId: input.assigneeId !== undefined ? input.assigneeId : undefined,
        dueDate: input.dueDate ? new Date(`${input.dueDate}T00:00:00.000Z`) : undefined,
        dueTime: input.dueTime !== undefined ? input.dueTime : undefined,
        status: input.status,
        reminderOffsetMinutes: input.reminderOffsetMinutes !== undefined ? input.reminderOffsetMinutes : undefined,
        reminderScheduledFor: reminderScheduledFor === undefined ? undefined : reminderScheduledFor,
        // A reschedule means the deadline moved -- any previously-sent reminder no longer applies to the new time.
        reminderSentAt: reminderScheduledFor !== undefined ? null : undefined,
      },
    });
    return toDomain(row);
  }

  async list(eventId: string): Promise<EventPreparationTask[]> {
    const rows = await this.client.eventPreparationTask.findMany({ where: { eventId }, orderBy: { dueDate: "asc" } });
    return rows.map(toDomain);
  }

  async findById(id: string): Promise<EventPreparationTask | null> {
    const row = await this.client.eventPreparationTask.findUnique({ where: { id } });
    return row ? toDomain(row) : null;
  }

  async delete(id: string): Promise<void> {
    await this.client.eventPreparationTask.delete({ where: { id } });
  }

  async findDueReminders(now: Date): Promise<EventPreparationTask[]> {
    const rows = await this.client.eventPreparationTask.findMany({
      where: { status: "pending", reminderScheduledFor: { not: null, lte: now }, reminderSentAt: null },
    });
    return rows.map(toDomain);
  }

  async markReminderSent(id: string): Promise<void> {
    await this.client.eventPreparationTask.update({ where: { id }, data: { reminderSentAt: new Date() } });
  }
}
