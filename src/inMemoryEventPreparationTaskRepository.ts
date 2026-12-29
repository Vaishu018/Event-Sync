import { randomUUID } from "node:crypto";
import { EventPreparationTaskNotFoundError, EventPreparationTaskRepository } from "./eventPreparationTaskRepository.js";
import { EventPreparationTask, EventPreparationTaskUpdateInput, NewEventPreparationTaskInput } from "./eventTypes.js";

export class InMemoryEventPreparationTaskRepository implements EventPreparationTaskRepository {
  private tasks = new Map<string, EventPreparationTask>();

  async create(eventId: string, input: NewEventPreparationTaskInput, reminderScheduledFor: Date | null): Promise<EventPreparationTask> {
    const now = new Date().toISOString();
    const task: EventPreparationTask = {
      id: randomUUID(),
      eventId,
      title: input.title,
      description: input.description ?? null,
      assigneeId: input.assigneeId ?? null,
      dueDate: input.dueDate,
      dueTime: input.dueTime ?? null,
      status: input.status ?? "pending",
      reminderOffsetMinutes: input.reminderOffsetMinutes ?? null,
      reminderScheduledFor: reminderScheduledFor ? reminderScheduledFor.toISOString() : null,
      reminderSentAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.tasks.set(task.id, task);
    return task;
  }

  async update(id: string, input: EventPreparationTaskUpdateInput, reminderScheduledFor?: Date | null): Promise<EventPreparationTask> {
    const existing = this.tasks.get(id);
    if (!existing) throw new EventPreparationTaskNotFoundError(id);
    const updated: EventPreparationTask = {
      ...existing,
      title: input.title ?? existing.title,
      description: input.description !== undefined ? input.description : existing.description,
      assigneeId: input.assigneeId !== undefined ? input.assigneeId : existing.assigneeId,
      dueDate: input.dueDate ?? existing.dueDate,
      dueTime: input.dueTime !== undefined ? input.dueTime : existing.dueTime,
      status: input.status ?? existing.status,
      reminderOffsetMinutes: input.reminderOffsetMinutes !== undefined ? input.reminderOffsetMinutes : existing.reminderOffsetMinutes,
      reminderScheduledFor:
        reminderScheduledFor === undefined ? existing.reminderScheduledFor : reminderScheduledFor ? reminderScheduledFor.toISOString() : null,
      // A reschedule means the deadline moved -- any previously-sent reminder no longer applies to the new time.
      reminderSentAt: reminderScheduledFor !== undefined ? null : existing.reminderSentAt,
      updatedAt: new Date().toISOString(),
    };
    this.tasks.set(id, updated);
    return updated;
  }

  async list(eventId: string): Promise<EventPreparationTask[]> {
    return Array.from(this.tasks.values())
      .filter((t) => t.eventId === eventId)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }

  async findById(id: string): Promise<EventPreparationTask | null> {
    return this.tasks.get(id) ?? null;
  }

  async delete(id: string): Promise<void> {
    this.tasks.delete(id);
  }

  async findDueReminders(now: Date): Promise<EventPreparationTask[]> {
    return Array.from(this.tasks.values()).filter(
      (t) =>
        t.status === "pending" &&
        t.reminderScheduledFor !== null &&
        t.reminderSentAt === null &&
        new Date(t.reminderScheduledFor).getTime() <= now.getTime()
    );
  }

  async markReminderSent(id: string): Promise<void> {
    const existing = this.tasks.get(id);
    if (!existing) return;
    existing.reminderSentAt = new Date().toISOString();
  }

  /** Test helper. */
  clear(): void {
    this.tasks.clear();
  }
}
