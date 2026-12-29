import { EmailTransport } from "./delivery/emailTransport.js";
import { EventPreparationTaskRepository } from "./eventPreparationTaskRepository.js";
import { EventRepository } from "./eventRepository.js";
import { EmployeeRepository } from "./repository.js";

export interface PreparationTaskReminderConfig {
  from: string;
}

export interface ProcessPreparationTaskRemindersResult {
  sent: number;
  skipped: number;
}

/**
 * Sends each preparation task's one-off deadline reminder, best-effort --
 * deliberately NOT the same retry/backoff/crash-recovery machinery
 * EventReminder uses (see eventReminderProcessor.ts). A task with no
 * assignee, or an assignee with no email on file, is marked processed
 * (not retried) rather than polled forever for something that can never
 * succeed; a transient send failure is similarly not retried in this v1.
 */
export async function processDuePreparationTaskReminders(
  tasks: EventPreparationTaskRepository,
  events: EventRepository,
  employees: EmployeeRepository,
  transport: EmailTransport,
  config: PreparationTaskReminderConfig,
  now: Date = new Date()
): Promise<ProcessPreparationTaskRemindersResult> {
  const due = await tasks.findDueReminders(now);
  const result: ProcessPreparationTaskRemindersResult = { sent: 0, skipped: 0 };

  for (const task of due) {
    try {
      const assignee = task.assigneeId ? await employees.findById(task.assigneeId) : null;
      if (!assignee?.email) {
        result.skipped++;
        await tasks.markReminderSent(task.id);
        continue;
      }

      const event = await events.findById(task.eventId);
      const when = task.dueTime ? `${task.dueDate} at ${task.dueTime}` : task.dueDate;
      const eventName = event?.name ?? "an event";
      const lines = [`Preparation task due: ${task.title}`, `For: ${eventName}`, `Due: ${when}`];
      if (task.description) lines.push("", task.description);

      await transport.sendMail({
        to: assignee.email,
        from: config.from,
        subject: `Preparation task due soon: ${task.title}`,
        text: lines.join("\n"),
      });
      result.sent++;
      await tasks.markReminderSent(task.id);
    } catch (err) {
      console.error(`Preparation task reminder ${task.id} failed to send:`, err);
      // No retry in this v1 -- left un-marked so the next poll tries again
      // once, but a persistently failing send (e.g. SMTP down) will keep
      // retrying every poll rather than backing off.
    }
  }

  return result;
}
