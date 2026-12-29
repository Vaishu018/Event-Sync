import { schedule, ScheduledTask } from "node-cron";
import { EmailTransport } from "./delivery/emailTransport.js";
import { EventMessageTemplateRepository } from "./eventMessageTemplateRepository.js";
import { EventRepository } from "./eventRepository.js";
import { EventReminderProcessorConfig, processDueReminders } from "./eventReminderProcessor.js";
import { InAppNotificationRepository } from "./inAppNotificationRepository.js";
import { AlertChannel, buildAlert } from "./monitoring/alerts.js";
import { EmployeeRepository } from "./repository.js";

// Every minute, not every 5 -- 15/30-minute and 1-hour-before offsets now
// exist, and a 5-minute poll could deliver those up to 5 minutes late.
export const DEFAULT_EVENT_REMINDER_CRON = "* * * * *";

/**
 * Polls every minute for due event reminders and sends them -- a polling
 * cadence (not one cron entry per reminder) because reminders fire at
 * arbitrary custom times set by the user, unlike the birthday pipeline's
 * single fixed daily time.
 */
export function scheduleEventReminderJob(
  eventRepo: EventRepository,
  employees: EmployeeRepository,
  transport: EmailTransport,
  notifications: InAppNotificationRepository,
  messageTemplates: EventMessageTemplateRepository,
  config: EventReminderProcessorConfig,
  alerts?: AlertChannel,
  cronExpression: string = DEFAULT_EVENT_REMINDER_CRON
): ScheduledTask {
  return schedule(cronExpression, async () => {
    try {
      const { sent, retried, failed } = await processDueReminders(eventRepo, employees, transport, notifications, messageTemplates, config);
      if (failed > 0) {
        await alerts?.send(buildAlert("delivery", "warning", `${failed} event reminder(s) failed terminally this run (${sent} sent, ${retried} retrying)`));
      }
    } catch (err) {
      console.error("Event reminder job crashed:", err);
      await alerts?.send(buildAlert("scheduler", "critical", `Event reminder job crashed: ${err instanceof Error ? err.message : String(err)}`));
    }
  });
}
