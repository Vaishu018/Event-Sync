import { EventMessageTemplateUpdateInput, NewEventMessageTemplateInput } from "./eventMessageTemplateTypes.js";
import {
  EventAgendaItemInput,
  EventPreparationTaskUpdateInput,
  EventReminderInput,
  EventRecipientInput,
  EventUpdateInput,
  NewEventInput,
  NewEventPreparationTaskInput,
  RecurrenceRule,
} from "./eventTypes.js";
import { EmployeeUpdateInput, NewEmployeeInput } from "./types.js";

const PREPARATION_TASK_STATUSES = new Set(["pending", "done"]);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const RECURRENCE_FREQUENCIES = new Set(["daily", "weekly", "monthly", "yearly"]);
const RECURRENCE_END_TYPES = new Set(["never", "after_count", "until_date"]);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[0-9+()\-.\s]{7,20}$/;
const URL_RE = /^https?:\/\/.+/i;
const MAX_TAG_LENGTH = 40;

export function isValidEmail(email: string): boolean {
  return EMAIL_RE.test(email.trim());
}

export function isValidPhone(phone: string): boolean {
  return PHONE_RE.test(phone.trim());
}

export function isValidTimezone(timezone: string): boolean {
  if (!timezone) return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

export function isValidCalendarDate(dateStr: string): boolean {
  if (!DATE_RE.test(dateStr)) return false;
  const [year, month, day] = dateStr.split("-").map(Number) as [number, number, number];
  if (month < 1 || month > 12) return false;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day < 1 || day > daysInMonth) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

/**
 * Validates a single employee input. Does not check for duplicate IDs —
 * that requires repository access and is done at the service layer.
 */
export function validateEmployeeInput(input: Partial<NewEmployeeInput>): string[] {
  const errors: string[] = [];

  if (!input.fullName || !input.fullName.trim()) {
    errors.push("fullName is required");
  }

  if (!input.birthdate || !input.birthdate.trim()) {
    errors.push("birthdate is required");
  } else if (!isValidCalendarDate(input.birthdate)) {
    errors.push(`birthdate "${input.birthdate}" is not a valid calendar date (expected YYYY-MM-DD)`);
  }

  if (!input.timezone || !input.timezone.trim()) {
    errors.push("timezone is required");
  } else if (!isValidTimezone(input.timezone)) {
    errors.push(`timezone "${input.timezone}" is not a recognized IANA timezone`);
  }

  if (input.email && input.email.trim() && !isValidEmail(input.email)) {
    errors.push(`email "${input.email}" is not a valid email address`);
  }

  if (input.phone && input.phone.trim() && !isValidPhone(input.phone)) {
    errors.push(`phone "${input.phone}" is not a valid phone number`);
  }

  return errors;
}

/**
 * Validates a partial update. Unlike `validateEmployeeInput`, a field that's
 * simply absent from the update (meaning "leave unchanged") is not an error —
 * only fields actually present get checked, and an explicitly-empty value
 * for a required field (e.g. `fullName: ""`) is rejected.
 */
export function validateEmployeeUpdateInput(input: EmployeeUpdateInput): string[] {
  const errors: string[] = [];

  if (input.fullName !== undefined && !input.fullName.trim()) {
    errors.push("fullName cannot be empty");
  }

  if (input.birthdate !== undefined) {
    if (!input.birthdate.trim()) {
      errors.push("birthdate cannot be empty");
    } else if (!isValidCalendarDate(input.birthdate)) {
      errors.push(`birthdate "${input.birthdate}" is not a valid calendar date (expected YYYY-MM-DD)`);
    }
  }

  if (input.timezone !== undefined) {
    if (!input.timezone.trim()) {
      errors.push("timezone cannot be empty");
    } else if (!isValidTimezone(input.timezone)) {
      errors.push(`timezone "${input.timezone}" is not a recognized IANA timezone`);
    }
  }

  if (input.email && input.email.trim() && !isValidEmail(input.email)) {
    errors.push(`email "${input.email}" is not a valid email address`);
  }

  if (input.phone && input.phone.trim() && !isValidPhone(input.phone)) {
    errors.push(`phone "${input.phone}" is not a valid phone number`);
  }

  return errors;
}

const EVENT_CATEGORIES = new Set(["Birthday", "Anniversary", "Meeting", "Company Event", "Festival", "Holiday", "Custom Event"]);
const EVENT_STATUSES = new Set(["draft", "active", "completed", "cancelled"]);
const EVENT_PRIORITIES = new Set(["low", "normal", "high", "urgent"]);
const RECIPIENT_TYPES = new Set(["employee", "department", "email", "all"]);
const REMINDER_OFFSETS = new Set([
  "at_event_time",
  "15_min_before",
  "30_min_before",
  "1_hour_before",
  "on_day",
  "1_day_before",
  "3_days_before",
  "7_days_before",
  "custom",
]);
const SUB_HOUR_OFFSETS = new Set(["15_min_before", "30_min_before", "1_hour_before"]);
const REMINDER_CHANNELS = new Set(["email", "in_app"]);
const EVENT_TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function validateRecipients(recipients: EventRecipientInput[] | undefined, errors: string[]): void {
  if (recipients === undefined) return;
  if (!Array.isArray(recipients)) {
    errors.push("recipients must be an array");
    return;
  }
  const seen = new Set<string>();
  recipients.forEach((r, i) => {
    if (!r || typeof r !== "object") {
      errors.push(`recipients[${i}] must be an object`);
      return;
    }
    if (!RECIPIENT_TYPES.has(r.type)) {
      errors.push(`recipients[${i}].type must be one of: ${[...RECIPIENT_TYPES].join(", ")}`);
      return;
    }
    if (r.type === "all") {
      // No value needed -- "all" fans out to every eligible employee at send time.
      return;
    }
    if (!r.value || typeof r.value !== "string" || !r.value.trim()) {
      errors.push(`recipients[${i}].value is required`);
      return;
    }
    if (r.type === "email" && !isValidEmail(r.value)) {
      errors.push(`recipients[${i}].value "${r.value}" is not a valid email address`);
      return;
    }
    const dedupeKey = `${r.type}:${r.value.trim().toLowerCase()}`;
    if (seen.has(dedupeKey)) {
      errors.push(`recipients[${i}] duplicates an earlier recipient (${r.type} "${r.value}")`);
    } else {
      seen.add(dedupeKey);
    }
  });
}

/**
 * Pure shape/format checks only -- offset enum membership, custom requiring
 * customDateTime, channel enum membership. Deliberately does NOT check
 * whether a sub-hour offset makes sense against an event time, since on a
 * partial update this function only sees whatever subset of fields that
 * particular request included -- see validateReminderTiming for why that
 * check lives separately.
 */
function validateReminders(reminders: EventReminderInput[] | undefined, errors: string[]): void {
  if (reminders === undefined) return;
  if (!Array.isArray(reminders)) {
    errors.push("reminders must be an array");
    return;
  }
  reminders.forEach((r, i) => {
    if (!r || typeof r !== "object") {
      errors.push(`reminders[${i}] must be an object`);
      return;
    }
    if (!REMINDER_OFFSETS.has(r.offset)) {
      errors.push(`reminders[${i}].offset "${r.offset}" is not a recognized offset`);
      return;
    }
    if (r.offset === "custom" && !r.customDateTime) {
      errors.push(`reminders[${i}].customDateTime is required when offset is "custom"`);
    }
    if (r.channel !== undefined && !REMINDER_CHANNELS.has(r.channel)) {
      errors.push(`reminders[${i}].channel must be one of: ${[...REMINDER_CHANNELS].join(", ")}`);
    }
  });
}

/**
 * Cross-field check: sub-hour offsets (15/30 min, 1 hour before) need the
 * event to actually have a specific time. `eventTime` must be the EFFECTIVE
 * value -- on a create this is simply input.eventTime, but on a partial
 * update it has to be resolved by the caller (input.eventTime if the update
 * touches it, otherwise the event's existing persisted eventTime), since an
 * update that only changes `reminders` and omits `eventTime` doesn't mean
 * "no event time", it means "leave the event time as it already is". Calling
 * this with a raw partial update's input.eventTime directly reintroduces
 * that bug -- always resolve first.
 */
export function validateReminderTiming(reminders: EventReminderInput[] | undefined, eventTime: string | null | undefined, errors: string[]): void {
  if (!reminders || !Array.isArray(reminders)) return;
  reminders.forEach((r, i) => {
    if (SUB_HOUR_OFFSETS.has(r.offset) && !eventTime) {
      errors.push(`reminders[${i}].offset "${r.offset}" requires the event to have a specific event time set`);
    }
  });
}

/**
 * Cross-field check: when both eventDate/endDate (and times) are present,
 * the end must not be before the start. Both date/time pairs must be the
 * EFFECTIVE values -- same resolve-before-calling rule as
 * validateReminderTiming applies on a partial update.
 */
export function validateDateRange(
  eventDate: string | undefined,
  eventTime: string | null | undefined,
  endDate: string | null | undefined,
  endTime: string | null | undefined,
  errors: string[]
): void {
  if (!eventDate || !endDate) return;
  if (endDate < eventDate) {
    errors.push("endDate cannot be before eventDate");
    return;
  }
  if (endDate === eventDate && eventTime && endTime && endTime < eventTime) {
    errors.push("endTime cannot be before eventTime on the same day");
  }
}

/** Validates a new event's full input, including its recipients and reminders. */
export function validateEventInput(input: Partial<NewEventInput>): string[] {
  const errors: string[] = [];

  if (!input.name || !input.name.trim()) {
    errors.push("name is required");
  }

  if (!input.category || !EVENT_CATEGORIES.has(input.category)) {
    errors.push(`category must be one of: ${[...EVENT_CATEGORIES].join(", ")}`);
  }

  if (!input.eventDate || !input.eventDate.trim()) {
    errors.push("eventDate is required");
  } else if (!isValidCalendarDate(input.eventDate)) {
    errors.push(`eventDate "${input.eventDate}" is not a valid calendar date (expected YYYY-MM-DD)`);
  }

  if (input.eventTime && !EVENT_TIME_RE.test(input.eventTime)) {
    errors.push(`eventTime "${input.eventTime}" is not a valid 24h time (expected HH:MM)`);
  }

  if (input.endDate && !isValidCalendarDate(input.endDate)) {
    errors.push(`endDate "${input.endDate}" is not a valid calendar date (expected YYYY-MM-DD)`);
  }
  if (input.endTime && !EVENT_TIME_RE.test(input.endTime)) {
    errors.push(`endTime "${input.endTime}" is not a valid 24h time (expected HH:MM)`);
  }
  validateDateRange(input.eventDate, input.eventTime, input.endDate, input.endTime, errors);

  if (input.priority !== undefined && !EVENT_PRIORITIES.has(input.priority)) {
    errors.push(`priority must be one of: ${[...EVENT_PRIORITIES].join(", ")}`);
  }

  if (input.status !== undefined && !EVENT_STATUSES.has(input.status)) {
    errors.push(`status must be one of: ${[...EVENT_STATUSES].join(", ")}`);
  }

  if (input.timezone !== undefined && input.timezone.trim() && !isValidTimezone(input.timezone)) {
    errors.push(`timezone "${input.timezone}" is not a recognized IANA timezone`);
  }

  if (input.meetingUrl && !URL_RE.test(input.meetingUrl.trim())) {
    errors.push("meetingUrl must be a valid http(s) URL");
  }
  validateTags(input.tags, errors);

  validateRecipients(input.recipients, errors);
  validateReminders(input.reminders, errors);
  validateReminderTiming(input.reminders, input.eventTime, errors);
  if (input.recurrence) validateRecurrenceRule(input.recurrence, errors);

  return errors;
}

/** `tags` is optional on both create and update, so this is safe to call on a partial payload either way. */
export function validateTags(tags: string[] | undefined, errors: string[]): void {
  if (tags === undefined) return;
  if (!Array.isArray(tags)) {
    errors.push("tags must be an array of strings");
    return;
  }
  const seen = new Set<string>();
  tags.forEach((tag, i) => {
    if (typeof tag !== "string" || !tag.trim()) {
      errors.push(`tags[${i}] must be a non-empty string`);
      return;
    }
    if (tag.length > MAX_TAG_LENGTH) {
      errors.push(`tags[${i}] must be ${MAX_TAG_LENGTH} characters or fewer`);
    }
    const key = tag.trim().toLowerCase();
    if (seen.has(key)) {
      errors.push(`tags contains a duplicate: "${tag}"`);
    }
    seen.add(key);
  });
}

/** Validates a recurrence rule (only ever supplied at event creation -- see NewEventInput.recurrence). */
export function validateRecurrenceRule(rule: RecurrenceRule, errors: string[]): void {
  if (!RECURRENCE_FREQUENCIES.has(rule.frequency)) {
    errors.push(`recurrence.frequency must be one of: ${[...RECURRENCE_FREQUENCIES].join(", ")}`);
  }
  if (!Number.isInteger(rule.interval) || rule.interval < 1) {
    errors.push("recurrence.interval must be a positive whole number");
  }
  if (!RECURRENCE_END_TYPES.has(rule.endType)) {
    errors.push(`recurrence.endType must be one of: ${[...RECURRENCE_END_TYPES].join(", ")}`);
  } else if (rule.endType === "after_count") {
    if (!rule.endCount || !Number.isInteger(rule.endCount) || rule.endCount < 1) {
      errors.push("recurrence.endCount is required and must be a positive whole number when endType is after_count");
    }
  } else if (rule.endType === "until_date") {
    if (!rule.endDate || !isValidCalendarDate(rule.endDate)) {
      errors.push("recurrence.endDate is required and must be a valid calendar date when endType is until_date");
    }
  }
}

/**
 * Validates a partial event update -- only fields actually present are
 * checked, and ONLY with checks that are safe to run on an incomplete
 * payload. Cross-field checks that depend on fields this specific request
 * might not include (reminders' sub-hour timing against eventTime, end date
 * against start date) are NOT run here -- see EventService.updateEvent,
 * which resolves the effective values against the event's existing
 * persisted record before re-running them. Running them here against the
 * raw partial input would misread "this field wasn't part of the update" as
 * "this field is unset", rejecting perfectly valid updates.
 */
export function validateEventUpdateInput(input: EventUpdateInput): string[] {
  const errors: string[] = [];

  if (input.name !== undefined && !input.name.trim()) {
    errors.push("name cannot be empty");
  }

  if (input.category !== undefined && !EVENT_CATEGORIES.has(input.category)) {
    errors.push(`category must be one of: ${[...EVENT_CATEGORIES].join(", ")}`);
  }

  if (input.eventDate !== undefined) {
    if (!input.eventDate.trim()) {
      errors.push("eventDate cannot be empty");
    } else if (!isValidCalendarDate(input.eventDate)) {
      errors.push(`eventDate "${input.eventDate}" is not a valid calendar date (expected YYYY-MM-DD)`);
    }
  }

  if (input.eventTime && !EVENT_TIME_RE.test(input.eventTime)) {
    errors.push(`eventTime "${input.eventTime}" is not a valid 24h time (expected HH:MM)`);
  }

  if (input.endDate && !isValidCalendarDate(input.endDate)) {
    errors.push(`endDate "${input.endDate}" is not a valid calendar date (expected YYYY-MM-DD)`);
  }
  if (input.endTime && !EVENT_TIME_RE.test(input.endTime)) {
    errors.push(`endTime "${input.endTime}" is not a valid 24h time (expected HH:MM)`);
  }

  if (input.priority !== undefined && !EVENT_PRIORITIES.has(input.priority)) {
    errors.push(`priority must be one of: ${[...EVENT_PRIORITIES].join(", ")}`);
  }

  if (input.status !== undefined && !EVENT_STATUSES.has(input.status)) {
    errors.push(`status must be one of: ${[...EVENT_STATUSES].join(", ")}`);
  }

  if (input.timezone !== undefined && input.timezone.trim() && !isValidTimezone(input.timezone)) {
    errors.push(`timezone "${input.timezone}" is not a recognized IANA timezone`);
  }

  if (input.meetingUrl && !URL_RE.test(input.meetingUrl.trim())) {
    errors.push("meetingUrl must be a valid http(s) URL");
  }
  validateTags(input.tags, errors);

  validateRecipients(input.recipients, errors);
  validateReminders(input.reminders, errors);

  return errors;
}

const MESSAGE_TEMPLATE_CATEGORIES = new Set([...EVENT_CATEGORIES, "General"]);

export function validateEventMessageTemplateInput(input: Partial<NewEventMessageTemplateInput>): string[] {
  const errors: string[] = [];
  if (!input.name || !input.name.trim()) errors.push("name is required");
  if (!input.category || !MESSAGE_TEMPLATE_CATEGORIES.has(input.category)) {
    errors.push(`category must be one of: ${[...MESSAGE_TEMPLATE_CATEGORIES].join(", ")}`);
  }
  if (!input.subject || !input.subject.trim()) errors.push("subject is required");
  if (!input.body || !input.body.trim()) errors.push("body is required");
  return errors;
}

export function validateEventMessageTemplateUpdateInput(input: EventMessageTemplateUpdateInput): string[] {
  const errors: string[] = [];
  if (input.name !== undefined && !input.name.trim()) errors.push("name cannot be empty");
  if (input.category !== undefined && !MESSAGE_TEMPLATE_CATEGORIES.has(input.category)) {
    errors.push(`category must be one of: ${[...MESSAGE_TEMPLATE_CATEGORIES].join(", ")}`);
  }
  if (input.subject !== undefined && !input.subject.trim()) errors.push("subject cannot be empty");
  if (input.body !== undefined && !input.body.trim()) errors.push("body cannot be empty");
  return errors;
}

export function validateEventAgendaItemInput(input: Partial<EventAgendaItemInput>): string[] {
  const errors: string[] = [];
  if (!input.text || !input.text.trim()) errors.push("text is required");
  return errors;
}

export function validateNewEventPreparationTaskInput(input: Partial<NewEventPreparationTaskInput>): string[] {
  const errors: string[] = [];
  if (!input.title || !input.title.trim()) errors.push("title is required");
  if (!input.dueDate || !input.dueDate.trim()) {
    errors.push("dueDate is required");
  } else if (!isValidCalendarDate(input.dueDate)) {
    errors.push(`dueDate "${input.dueDate}" is not a valid calendar date (expected YYYY-MM-DD)`);
  }
  if (input.dueTime && !EVENT_TIME_RE.test(input.dueTime)) {
    errors.push(`dueTime "${input.dueTime}" is not a valid 24h time (expected HH:MM)`);
  }
  if (input.status !== undefined && !PREPARATION_TASK_STATUSES.has(input.status)) {
    errors.push(`status must be one of: ${[...PREPARATION_TASK_STATUSES].join(", ")}`);
  }
  if (input.reminderOffsetMinutes !== undefined && input.reminderOffsetMinutes !== null) {
    if (!Number.isInteger(input.reminderOffsetMinutes) || input.reminderOffsetMinutes < 0) {
      errors.push("reminderOffsetMinutes must be a non-negative whole number of minutes");
    }
  }
  return errors;
}

export function validateEventPreparationTaskUpdateInput(input: EventPreparationTaskUpdateInput): string[] {
  const errors: string[] = [];
  if (input.title !== undefined && !input.title.trim()) errors.push("title cannot be empty");
  if (input.dueDate !== undefined && !isValidCalendarDate(input.dueDate)) {
    errors.push(`dueDate "${input.dueDate}" is not a valid calendar date (expected YYYY-MM-DD)`);
  }
  if (input.dueTime && !EVENT_TIME_RE.test(input.dueTime)) {
    errors.push(`dueTime "${input.dueTime}" is not a valid 24h time (expected HH:MM)`);
  }
  if (input.status !== undefined && !PREPARATION_TASK_STATUSES.has(input.status)) {
    errors.push(`status must be one of: ${[...PREPARATION_TASK_STATUSES].join(", ")}`);
  }
  if (input.reminderOffsetMinutes !== undefined && input.reminderOffsetMinutes !== null) {
    if (!Number.isInteger(input.reminderOffsetMinutes) || input.reminderOffsetMinutes < 0) {
      errors.push("reminderOffsetMinutes must be a non-negative whole number of minutes");
    }
  }
  return errors;
}
