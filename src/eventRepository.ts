import { DueReminder, Event, EventListFilters, EventListResult, EventReminder, EventUpdateInput, NewEventInput, ReminderAttemptOutcome } from "./eventTypes.js";

export class EventNotFoundError extends Error {
  constructor(id: string) {
    super(`No event found with id ${id}`);
    this.name = "EventNotFoundError";
  }
}

export class ReminderNotFoundError extends Error {
  constructor(id: string) {
    super(`No reminder found with id ${id}`);
    this.name = "ReminderNotFoundError";
  }
}

export class ReminderNotRetryableError extends Error {
  constructor(id: string, status: string) {
    super(`Reminder ${id} cannot be retried -- its status is "${status}", not "failed"`);
    this.name = "ReminderNotRetryableError";
  }
}

export interface EventRepository {
  create(input: NewEventInput): Promise<Event>;
  update(id: string, input: EventUpdateInput): Promise<Event>;
  findById(id: string): Promise<Event | null>;
  list(filters?: EventListFilters): Promise<EventListResult>;
  delete(id: string): Promise<void>;
  /** Sets the event's status to "cancelled" and every still-pending ("scheduled"/"processing") reminder of it to "cancelled" too, so none of them fire. */
  cancelEvent(id: string): Promise<Event>;
  /** Clones an event (new id, status reset to "draft", same recipients/reminders definitions recomputed fresh) -- "name (Copy)" naming is the service layer's job, not the repository's. Never carries seriesId/seriesIndex/recurrence over; a duplicate is always a standalone one-off. */
  duplicate(id: string, nameOverride: string): Promise<Event>;
  /** Every event sharing `seriesId` whose seriesIndex is >= `fromIndex`, ordered by seriesIndex ascending -- used by "cancel this and every future occurrence in the series." */
  listSeriesFrom(seriesId: string, fromIndex: number): Promise<Event[]>;
  /** Every distinct tag used across any event, sorted alphabetically -- powers the tag-input's autocomplete suggestions. */
  listAllTags(): Promise<string[]>;
  /** Resets a "failed" reminder back to "scheduled", due immediately, retryCount reset to 0. Throws ReminderNotFoundError / ReminderNotRetryableError. */
  retryReminder(reminderId: string): Promise<EventReminder>;
  /**
   * Reminders that are enabled, still "scheduled" (or "processing" but stuck
   * past a recovery window -- see the implementation), due at or before `now`,
   * and whose parent event is "active" -- draft/completed/cancelled events
   * never produce due reminders. The reminder processor's poll query.
   */
  findDueReminders(now: Date): Promise<DueReminder[]>;
  /** Marks a reminder "processing" right before an attempt starts -- lets a crash mid-send be told apart from "never picked up" on restart. */
  markReminderProcessing(reminderId: string): Promise<void>;
  /** Applies the outcome of one delivery attempt: sent, scheduled for a retry, or terminally failed. */
  applyReminderAttempt(reminderId: string, outcome: ReminderAttemptOutcome): Promise<void>;
}
