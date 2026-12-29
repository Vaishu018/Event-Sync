import { schedule, ScheduledTask } from "node-cron";
import { EmailTransport } from "./delivery/emailTransport.js";
import { EventPreparationTaskRepository } from "./eventPreparationTaskRepository.js";
import { EventRepository } from "./eventRepository.js";
import { AlertChannel, buildAlert } from "./monitoring/alerts.js";
import { PreparationTaskReminderConfig, processDuePreparationTaskReminders } from "./preparationTaskReminderProcessor.js";
import { EmployeeRepository } from "./repository.js";

/** Every 5 minutes -- a preparation-task deadline reminder doesn't need minute-level precision the way an event reminder does. */
export const DEFAULT_PREPARATION_TASK_REMINDER_CRON = "*/5 * * * *";

export function schedulePreparationTaskReminderJob(
  tasks: EventPreparationTaskRepository,
  events: EventRepository,
  employees: EmployeeRepository,
  transport: EmailTransport,
  config: PreparationTaskReminderConfig,
  alerts?: AlertChannel,
  cronExpression: string = DEFAULT_PREPARATION_TASK_REMINDER_CRON
): ScheduledTask {
  return schedule(cronExpression, async () => {
    try {
      await processDuePreparationTaskReminders(tasks, events, employees, transport, config);
    } catch (err) {
      console.error("Preparation task reminder job crashed:", err);
      await alerts?.send(buildAlert("scheduler", "critical", `Preparation task reminder job crashed: ${err instanceof Error ? err.message : String(err)}`));
    }
  });
}
