import { computePreparationTaskReminderInstant } from "./eventReminders.js";
import { EventNotFoundError, EventRepository } from "./eventRepository.js";
import { EventPreparationTaskNotFoundError, EventPreparationTaskRepository } from "./eventPreparationTaskRepository.js";
import { Event, EventPreparationTask, EventPreparationTaskUpdateInput, NewEventPreparationTaskInput } from "./eventTypes.js";
import { validateEventPreparationTaskUpdateInput, validateNewEventPreparationTaskInput } from "./validation.js";

export class EventPreparationTaskValidationError extends Error {
  constructor(public readonly errors: string[]) {
    super(`Invalid preparation task input: ${errors.join("; ")}`);
    this.name = "EventPreparationTaskValidationError";
  }
}

function reminderInstantFor(event: Event, dueDate: string, dueTime: string | null, offsetMinutes: number | null): Date | null {
  if (offsetMinutes === null || offsetMinutes === undefined) return null;
  return computePreparationTaskReminderInstant(dueDate, dueTime, event.timezone, offsetMinutes);
}

export class EventPreparationTaskService {
  constructor(
    private readonly repo: EventPreparationTaskRepository,
    private readonly events: EventRepository
  ) {}

  async createTask(eventId: string, input: NewEventPreparationTaskInput): Promise<EventPreparationTask> {
    const errors = validateNewEventPreparationTaskInput(input);
    if (errors.length > 0) throw new EventPreparationTaskValidationError(errors);

    const event = await this.events.findById(eventId);
    if (!event) throw new EventNotFoundError(eventId);

    const reminderScheduledFor = reminderInstantFor(event, input.dueDate, input.dueTime ?? null, input.reminderOffsetMinutes ?? null);
    return this.repo.create(eventId, input, reminderScheduledFor);
  }

  async updateTask(id: string, input: EventPreparationTaskUpdateInput): Promise<EventPreparationTask> {
    const errors = validateEventPreparationTaskUpdateInput(input);
    if (errors.length > 0) throw new EventPreparationTaskValidationError(errors);

    const existing = await this.repo.findById(id);
    if (!existing) throw new EventPreparationTaskNotFoundError(id);

    // Only recompute (and pass to the repo, which clears reminderSentAt) when
    // something that actually affects the reminder's fire time changed --
    // an unrelated field edit (e.g. just the description) must never reset
    // an already-sent reminder's state.
    const touchesTiming = input.dueDate !== undefined || input.dueTime !== undefined || input.reminderOffsetMinutes !== undefined;
    if (!touchesTiming) return this.repo.update(id, input);

    const event = await this.events.findById(existing.eventId);
    if (!event) throw new EventNotFoundError(existing.eventId);

    const effectiveDueDate = input.dueDate ?? existing.dueDate;
    const effectiveDueTime = input.dueTime !== undefined ? input.dueTime : existing.dueTime;
    const effectiveOffset = input.reminderOffsetMinutes !== undefined ? input.reminderOffsetMinutes : existing.reminderOffsetMinutes;
    const reminderScheduledFor = reminderInstantFor(event, effectiveDueDate, effectiveDueTime, effectiveOffset);
    return this.repo.update(id, input, reminderScheduledFor);
  }

  async listTasks(eventId: string): Promise<EventPreparationTask[]> {
    return this.repo.list(eventId);
  }

  async deleteTask(id: string): Promise<void> {
    return this.repo.delete(id);
  }
}
