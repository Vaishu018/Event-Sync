export type EventCategory = "Birthday" | "Anniversary" | "Meeting" | "Company Event" | "Festival" | "Holiday" | "Custom Event";

export type EventStatus = "draft" | "active" | "completed" | "cancelled";

export type EventPriority = "low" | "normal" | "high" | "urgent";

export type ReminderOffset =
  | "at_event_time"
  | "15_min_before"
  | "30_min_before"
  | "1_hour_before"
  | "on_day"
  | "1_day_before"
  | "3_days_before"
  | "7_days_before"
  | "custom";

export type ReminderStatus = "scheduled" | "processing" | "sent" | "failed" | "cancelled" | "disabled";

export type ReminderChannel = "email" | "in_app";

export type RecipientType = "employee" | "department" | "email" | "all";

export type RecurrenceFrequency = "daily" | "weekly" | "monthly" | "yearly";
export type RecurrenceEndType = "never" | "after_count" | "until_date";

export interface RecurrenceRule {
  frequency: RecurrenceFrequency;
  /** How many units of `frequency` between occurrences; 1 = every one, 2 = every other, etc. */
  interval: number;
  endType: RecurrenceEndType;
  /** Required (and only meaningful) when endType === "after_count". Counts occurrences, including the first. */
  endCount?: number | null;
  /** Required (and only meaningful) when endType === "until_date". YYYY-MM-DD, inclusive. */
  endDate?: string | null;
}

export interface EventRecipient {
  id: string;
  eventId: string;
  type: RecipientType;
  /** employeeId, department name, raw email address, or "" for type "all". */
  value: string;
}

export interface EventRecipientInput {
  type: RecipientType;
  value: string;
}

export interface EventReminder {
  id: string;
  eventId: string;
  offset: ReminderOffset;
  /** Only meaningful when offset === "custom"; ISO datetime. */
  customDateTime: string | null;
  enabled: boolean;
  /** Precomputed fire time (ISO datetime, UTC) the reminder processor polls against. */
  scheduledFor: string;
  status: ReminderStatus;
  channel: ReminderChannel;
  retryCount: number;
  sentAt: string | null;
  error: string | null;
  /** Used to detect a reminder stuck in "processing" after a crash mid-send, so a restart can safely retry it. */
  updatedAt: string;
}

export interface EventReminderInput {
  /** Present when this input is editing an existing reminder (matched against EventReminder.id); absent for a brand-new one. Lets EventRepository.update tell "unchanged" apart from "replace everything" -- see diffReminders. */
  id?: string;
  offset: ReminderOffset;
  customDateTime?: string | null;
  enabled?: boolean;
  channel?: ReminderChannel;
}

export interface Event {
  id: string;
  name: string;
  category: EventCategory;
  /** ISO date, YYYY-MM-DD. */
  eventDate: string;
  /** HH:MM (24h), or null if the event has no specific time. */
  eventTime: string | null;
  endDate: string | null;
  endTime: string | null;
  description: string | null;
  organizer: string | null;
  location: string | null;
  priority: EventPriority;
  status: EventStatus;
  timezone: string;
  createdBy: string | null;
  posterTemplateId: string | null;
  messageTemplateId: string | null;
  /** Shared by every occurrence of the same recurring series; null for a one-off event. */
  seriesId: string | null;
  /** 0-based position within the series (0 = the first/anchor occurrence); null for a one-off event. */
  seriesIndex: number | null;
  /** The recurrence rule, copied identically onto every occurrence in the series; null for a one-off event. */
  recurrence: RecurrenceRule | null;
  /** Online meeting link (Zoom/Meet/Teams/etc); purely informational, not validated against any provider. */
  meetingUrl: string | null;
  /** When true, eventTime is ignored and sub-hour reminder offsets are rejected -- there's no time of day to offset from. */
  isAllDay: boolean;
  tags: string[];
  /** The employee this event is assigned to/responsible for -- distinct from `organizer` (free text) and `createdBy` (the admin login). */
  ownerId: string | null;
  recipients: EventRecipient[];
  reminders: EventReminder[];
  createdAt: string;
  updatedAt: string;
}

export interface NewEventInput {
  name: string;
  category: EventCategory;
  eventDate: string;
  eventTime?: string | null;
  endDate?: string | null;
  endTime?: string | null;
  description?: string | null;
  organizer?: string | null;
  location?: string | null;
  priority?: EventPriority;
  status?: EventStatus;
  /** Defaults to "UTC" when omitted, same convention as NewEmployeeInput. */
  timezone?: string;
  createdBy?: string | null;
  posterTemplateId?: string | null;
  messageTemplateId?: string | null;
  meetingUrl?: string | null;
  isAllDay?: boolean;
  tags?: string[];
  ownerId?: string | null;
  /** Set by the caller (API/form) to make this a recurring event; the service generates the rest of the occurrences from it. Not settable via update -- see EventService.createEvent. */
  recurrence?: RecurrenceRule | null;
  /** Internal: set by EventService when it loops to create occurrence #2, #3, ... of a series. Never set directly by the API/form. */
  seriesId?: string | null;
  seriesIndex?: number | null;
  recipients: EventRecipientInput[];
  reminders: EventReminderInput[];
}

export interface EventUpdateInput {
  name?: string;
  category?: EventCategory;
  eventDate?: string;
  eventTime?: string | null;
  endDate?: string | null;
  endTime?: string | null;
  description?: string | null;
  organizer?: string | null;
  location?: string | null;
  priority?: EventPriority;
  status?: EventStatus;
  timezone?: string;
  posterTemplateId?: string | null;
  messageTemplateId?: string | null;
  meetingUrl?: string | null;
  isAllDay?: boolean;
  tags?: string[];
  ownerId?: string | null;
  recipients?: EventRecipientInput[];
  reminders?: EventReminderInput[];
}

export interface EventAttachment {
  id: string;
  eventId: string;
  originalName: string;
  storedFilename: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface EventAgendaItem {
  id: string;
  eventId: string;
  text: string;
  sortOrder: number;
}

export interface EventAgendaItemInput {
  text: string;
  sortOrder?: number;
}

export type PreparationTaskStatus = "pending" | "done";

export interface EventPreparationTask {
  id: string;
  eventId: string;
  title: string;
  description: string | null;
  assigneeId: string | null;
  /** YYYY-MM-DD */
  dueDate: string;
  dueTime: string | null;
  status: PreparationTaskStatus;
  reminderOffsetMinutes: number | null;
  reminderScheduledFor: string | null;
  reminderSentAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NewEventPreparationTaskInput {
  title: string;
  description?: string | null;
  assigneeId?: string | null;
  dueDate: string;
  dueTime?: string | null;
  status?: PreparationTaskStatus;
  reminderOffsetMinutes?: number | null;
}

export interface EventPreparationTaskUpdateInput {
  title?: string;
  description?: string | null;
  assigneeId?: string | null;
  dueDate?: string;
  dueTime?: string | null;
  status?: PreparationTaskStatus;
  reminderOffsetMinutes?: number | null;
}

export type EventSortField = "eventDate" | "createdAt" | "name";
export type SortDirection = "asc" | "desc";

export interface EventListFilters {
  category?: string;
  status?: string;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  sortBy?: EventSortField;
  sortDir?: SortDirection;
  page?: number;
  pageSize?: number;
}

export interface EventListResult {
  events: Event[];
  total: number;
}

/** One due reminder paired with the event it belongs to, as returned by the "find due" query the reminder processor polls. Only reminders belonging to an "active" event are ever returned. */
export interface DueReminder {
  reminder: EventReminder;
  event: Event;
}

/** The outcome of one delivery attempt, applied by EventRepository.applyReminderAttempt. */
export type ReminderAttemptOutcome =
  | { kind: "sent" }
  | { kind: "retry"; error: string; nextScheduledFor: Date; retryCount: number }
  | { kind: "failed"; error: string };

export interface InAppNotification {
  id: string;
  eventId: string | null;
  reminderId: string | null;
  title: string;
  message: string;
  createdAt: string;
  readAt: string | null;
}

export interface EventImportRowError {
  row: number;
  input: unknown;
  errors: string[];
}

export interface EventImportResult {
  created: Event[];
  failed: EventImportRowError[];
}
