import { schedule, ScheduledTask } from "node-cron";
import { AlertChannel, buildAlert } from "./monitoring/alerts.js";
import { EmployeeRepository } from "./repository.js";
import { ReminderService } from "./reminderService.js";

export const DEFAULT_WEEKLY_DIGEST_CRON = "0 8 * * MON";
export const DEFAULT_ONE_DAY_BEFORE_CRON = "0 8 * * *";

/**
 * Schedules HR's two reminder emails: a weekly digest (Mondays) and a
 * same-day-before nudge (every day) — both server-wall-clock, not
 * per-employee-timezone, since HR is a single fixed recipient. Independent
 * of `scheduleDailyJobs` (Session 4), which is what actually renders posters.
 */
export function scheduleReminderJobs(
  service: ReminderService,
  repo: EmployeeRepository,
  alerts?: AlertChannel,
  options: { weeklyCronExpression?: string; oneDayBeforeCronExpression?: string; enableOneDayBefore?: boolean } = {}
): ScheduledTask[] {
  const weekly = schedule(options.weeklyCronExpression ?? DEFAULT_WEEKLY_DIGEST_CRON, async () => {
    try {
      await service.sendWeeklyDigest(repo);
    } catch (err) {
      console.error("Weekly birthday digest reminder failed:", err);
      await alerts?.send(buildAlert("delivery", "warning", `Weekly birthday digest reminder failed: ${err instanceof Error ? err.message : String(err)}`));
    }
  });

  if (options.enableOneDayBefore === false) return [weekly];

  const oneDayBefore = schedule(options.oneDayBeforeCronExpression ?? DEFAULT_ONE_DAY_BEFORE_CRON, async () => {
    try {
      const { failed } = await service.sendOneDayReminders(repo);
      if (failed > 0) {
        await alerts?.send(buildAlert("delivery", "warning", `${failed} one-day-before reminder(s) failed to send`));
      }
    } catch (err) {
      console.error("One-day-before birthday reminder job failed:", err);
      await alerts?.send(buildAlert("delivery", "warning", `One-day-before birthday reminder job failed: ${err instanceof Error ? err.message : String(err)}`));
    }
  });

  return [weekly, oneDayBefore];
}
