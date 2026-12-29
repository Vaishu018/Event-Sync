import { EventPreparationTask, EventPreparationTaskUpdateInput, NewEventPreparationTaskInput } from "./eventTypes.js";

export class EventPreparationTaskNotFoundError extends Error {
  constructor(id: string) {
    super(`No preparation task found with id ${id}`);
    this.name = "EventPreparationTaskNotFoundError";
  }
}

export interface EventPreparationTaskRepository {
  /**
   * `reminderScheduledFor` is computed by the service (it needs the parent
   * event's timezone, which the repository doesn't have) -- null means "no
   * reminder for this task" (reminderOffsetMinutes wasn't set).
   */
  create(eventId: string, input: NewEventPreparationTaskInput, reminderScheduledFor: Date | null): Promise<EventPreparationTask>;
  /** `reminderScheduledFor`: undefined = leave it as it is, null = clear it, a Date = recompute it to this. */
  update(id: string, input: EventPreparationTaskUpdateInput, reminderScheduledFor?: Date | null): Promise<EventPreparationTask>;
  /** Ordered by dueDate ascending. */
  list(eventId: string): Promise<EventPreparationTask[]>;
  findById(id: string): Promise<EventPreparationTask | null>;
  delete(id: string): Promise<void>;
  /**
   * Tasks that are still "pending", have a reminderOffsetMinutes set, haven't
   * already had their one-off deadline reminder sent, and whose
   * (dueDate, dueTime) minus that offset has arrived by `now`.
   */
  findDueReminders(now: Date): Promise<EventPreparationTask[]>;
  /** Marks the one-off deadline reminder as sent, so it's never sent twice. */
  markReminderSent(id: string): Promise<void>;
}
