import { EmailTransport } from "./delivery/emailTransport.js";
import { renderEventMessage } from "./eventMessageTemplate.js";
import { EventMessageTemplateRepository } from "./eventMessageTemplateRepository.js";
import { EventRepository } from "./eventRepository.js";
import { Event, EventRecipient, EventReminder } from "./eventTypes.js";
import { InAppNotificationRepository } from "./inAppNotificationRepository.js";
import { EmployeeRepository } from "./repository.js";

export interface EventReminderProcessorConfig {
  from: string;
}

export interface ProcessRemindersResult {
  sent: number;
  retried: number;
  failed: number;
}

/** Retry delays, indexed by how many attempts have already failed (0 = first failure). Exhausting this list means terminal failure. */
const RETRY_DELAYS_MINUTES = [5, 15, 30];

/** The built-in fallback used when the event has no message template selected. */
function formatDefaultReminderMessage(event: Event): { subject: string; text: string } {
  const when = event.eventTime ? `${event.eventDate} at ${event.eventTime}` : event.eventDate;
  const lines = [`Reminder: ${event.name}`, `Category: ${event.category}`, `When: ${when}`];
  if (event.location) lines.push(`Where: ${event.location}`);
  if (event.organizer) lines.push(`Organizer: ${event.organizer}`);
  if (event.description) lines.push("", event.description);

  return { subject: `Reminder: ${event.name} (${when})`, text: lines.join("\n") };
}

/** Uses the event's selected message template (with real placeholder substitution) when one's set, otherwise the built-in fallback format. */
async function formatReminderMessage(event: Event, messageTemplates: EventMessageTemplateRepository): Promise<{ subject: string; text: string }> {
  if (!event.messageTemplateId) return formatDefaultReminderMessage(event);

  const template = await messageTemplates.findById(event.messageTemplateId);
  if (!template) return formatDefaultReminderMessage(event);

  const rendered = renderEventMessage(template, event);
  return { subject: rendered.subject, text: rendered.body };
}

/** Expands one recipient into concrete email addresses -- a "department" fans out to every eligible employee in it, "all" to every eligible employee. */
async function resolveRecipientEmails(recipient: EventRecipient, employees: EmployeeRepository): Promise<string[]> {
  if (recipient.type === "email") return [recipient.value];

  if (recipient.type === "employee") {
    const employee = await employees.findById(recipient.value);
    return employee?.email ? [employee.email] : [];
  }

  if (recipient.type === "all") {
    const all = await employees.list({ includeOptedOut: false });
    return all.filter((e) => e.email).map((e) => e.email as string);
  }

  // department
  const all = await employees.list({ includeOptedOut: false });
  return all.filter((e) => e.department === recipient.value && e.email).map((e) => e.email as string);
}

async function resolveAllRecipientEmails(event: Event, employees: EmployeeRepository): Promise<string[]> {
  const perRecipient = await Promise.all(event.recipients.map((r) => resolveRecipientEmails(r, employees)));
  return Array.from(new Set(perRecipient.flat()));
}

/** A structural problem (no recipients resolve to anything) that retrying won't fix on its own -- always terminal, never goes through the retry budget. */
export class NoRecipientsError extends Error {}

/** One delivery attempt for one due reminder. Throws on failure; the caller decides retry vs. terminal failure. */
async function attemptDelivery(
  reminder: EventReminder,
  event: Event,
  employees: EmployeeRepository,
  transport: EmailTransport,
  notifications: InAppNotificationRepository,
  messageTemplates: EventMessageTemplateRepository,
  config: EventReminderProcessorConfig
): Promise<void> {
  const { subject, text } = await formatReminderMessage(event, messageTemplates);

  // In-app reminders notify whoever's using this admin panel, not an external
  // inbox -- they don't need a resolvable recipient to be useful (e.g. a quick,
  // attendee-less personal appointment), so only the email channel requires one.
  if (reminder.channel === "in_app") {
    const recipients = await resolveAllRecipientEmails(event, employees);
    await notifications.create({
      eventId: event.id,
      reminderId: reminder.id,
      title: subject,
      message: recipients.length > 0 ? `${text}\n\nRecipients: ${recipients.join(", ")}` : text,
    });
    return;
  }

  const recipients = await resolveAllRecipientEmails(event, employees);
  if (recipients.length === 0) {
    throw new NoRecipientsError("No resolvable recipient email addresses for this event");
  }
  // Resolves (provider accepted it) or throws (rejected/transient failure) --
  // this is the only basis for ever marking a reminder "sent".
  await transport.sendMail({ to: recipients.join(","), from: config.from, subject, text });
}

/**
 * Sends every reminder that's currently due, one at a time -- isolating one
 * event's failure from the rest, same isolation principle the birthday
 * pipeline already uses. Each attempt is bracketed by "processing" so a
 * crash mid-send is recoverable (see EventRepository.findDueReminders), and
 * a transient failure is retried with backoff up to RETRY_DELAYS_MINUTES.length
 * times before being marked terminally "failed".
 */
export async function processDueReminders(
  eventRepo: EventRepository,
  employees: EmployeeRepository,
  transport: EmailTransport,
  notifications: InAppNotificationRepository,
  messageTemplates: EventMessageTemplateRepository,
  config: EventReminderProcessorConfig,
  now: Date = new Date()
): Promise<ProcessRemindersResult> {
  const due = await eventRepo.findDueReminders(now);
  const result: ProcessRemindersResult = { sent: 0, retried: 0, failed: 0 };

  for (const { reminder, event } of due) {
    await eventRepo.markReminderProcessing(reminder.id);
    try {
      await attemptDelivery(reminder, event, employees, transport, notifications, messageTemplates, config);
      await eventRepo.applyReminderAttempt(reminder.id, { kind: "sent" });
      result.sent++;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`Event reminder ${reminder.id} (event ${event.id}) delivery attempt failed:`, err);
      const nextDelayMinutes = err instanceof NoRecipientsError ? undefined : RETRY_DELAYS_MINUTES[reminder.retryCount];
      try {
        if (nextDelayMinutes !== undefined) {
          await eventRepo.applyReminderAttempt(reminder.id, {
            kind: "retry",
            error: message,
            nextScheduledFor: new Date(now.getTime() + nextDelayMinutes * 60 * 1000),
            retryCount: reminder.retryCount + 1,
          });
          result.retried++;
        } else {
          await eventRepo.applyReminderAttempt(reminder.id, { kind: "failed", error: message });
          result.failed++;
        }
      } catch (applyErr) {
        console.error(`Also failed to record the outcome for reminder ${reminder.id}:`, applyErr);
      }
    }
  }

  return result;
}
