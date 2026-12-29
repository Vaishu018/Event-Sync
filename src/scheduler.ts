import { schedule, ScheduledTask } from "node-cron";
import { getEmployeesWithBirthdayToday, localDateString } from "./birthdayDetection.js";
import { PosterDeliveryPayload } from "./delivery/deliveryChannel.js";
import { DeliveryService } from "./delivery/deliveryService.js";
import { AlertChannel, buildAlert } from "./monitoring/alerts.js";
import { findMissedRuns } from "./monitoring/missedRuns.js";
import { formatDigestReadyMessage, NotificationChannel } from "./notifications.js";
import { PosterApprovalRepository } from "./posterApprovalRepository.js";
import { PosterRenderer } from "./posterRenderer.js";
import { EmployeeRepository } from "./repository.js";
import { RunRecordRepository } from "./runRecordRepository.js";
import { DailyRunRecord } from "./runRecordTypes.js";

export const DEFAULT_CRON_EXPRESSION = "0 9 * * *";

/**
 * When provided, every successfully rendered poster in a run is auto-approved
 * and delivered immediately — no HR approval click in between. Omit to keep
 * the original human-in-the-loop flow (posters sit pending in the dashboard
 * until someone approves them, per PRD v1's default).
 */
export interface AutoDeliverConfig {
  approvals: PosterApprovalRepository;
  deliveryService: DeliveryService;
  deliveryConcurrency?: number;
}

export interface SchedulerDeps {
  repo: EmployeeRepository;
  renderer: PosterRenderer;
  runRecords: RunRecordRepository;
  /** If provided, pinged once per run so HR knows a digest (Session 5) is ready to review. */
  notifier?: NotificationChannel;
  /** If provided, fires on render failures within a run and on the job itself failing. */
  alerts?: AlertChannel;
  /** How many employees to render in parallel — see Session 7's load test. Default 1 (sequential). */
  renderConcurrency?: number;
  autoDeliver?: AutoDeliverConfig;
}

/**
 * Auto-approves and delivers every successfully rendered poster for this run,
 * isolating one employee's failure from the rest — same isolation principle
 * as rendering itself. A poster that fails to auto-approve is simply skipped
 * (left pending for manual review) rather than aborting the others.
 */
async function autoApproveAndDeliver(deps: SchedulerDeps, date: string, succeeded: DailyRunRecord["succeeded"]): Promise<void> {
  if (!deps.autoDeliver || succeeded.length === 0) return;
  const { approvals, deliveryService, deliveryConcurrency } = deps.autoDeliver;

  const posters: PosterDeliveryPayload[] = [];
  for (const success of succeeded) {
    if (!success.filePath) continue;
    try {
      await approvals.getOrCreate(date, success.employeeId, success.filePath);
      await approvals.setStatus(date, success.employeeId, "approved", "system-auto");
      const employee = await deps.repo.findById(success.employeeId);
      posters.push({
        date,
        employeeId: success.employeeId,
        employeeName: employee?.fullName ?? "(unknown employee)",
        department: employee?.department ?? null,
        posterPath: success.filePath,
      });
    } catch (err) {
      console.error(`Auto-approval failed for employee ${success.employeeId} on ${date}:`, err);
    }
  }
  if (posters.length === 0) return;

  const records = await deliveryService.deliverApprovedForDate(posters, { concurrency: deliveryConcurrency });
  const failed = records.filter((r) => r.status === "failed");
  if (deps.alerts && failed.length > 0) {
    const summary = failed.map((r) => `${r.channel}/${r.employeeId}`).slice(0, 5).join(", ");
    await deps.alerts.send(
      buildAlert(
        "delivery",
        "warning",
        `${failed.length} of ${records.length} auto-delivery attempt(s) failed for ${date}: ${summary}${failed.length > 5 ? ", ..." : ""}`
      )
    );
  }
}

/**
 * Detects and renders today's birthdays for a single timezone group, then
 * persists a DailyRunRecord for Session 5 to read. `date` is the already
 * -resolved local calendar date (YYYY-MM-DD) for `timezone` — the caller
 * decides whether that's "right now" (`localDateString(new Date(), timezone)`,
 * used by the live cron job) or an arbitrary past date (used by the manual
 * re-run/backfill CLI). Splitting it this way is what lets the same function
 * serve both call sites.
 */
export async function runDailyJob(deps: SchedulerDeps, timezone: string, date: string): Promise<DailyRunRecord> {
  const employees = await getEmployeesWithBirthdayToday(deps.repo, timezone, date);
  const employeeIds = employees.map((e) => e.id);
  const report = await deps.renderer.renderForDate(date, employeeIds, { concurrency: deps.renderConcurrency ?? 1 });
  const record = await deps.runRecords.create({
    date,
    timezone,
    employeeIds,
    succeeded: report.succeeded,
    failed: report.failed,
  });
  if (deps.notifier) {
    await deps.notifier.send(formatDigestReadyMessage(date, timezone, employeeIds.length));
  }
  if (deps.alerts && report.failed.length > 0) {
    const failedIds = report.failed.map((r) => r.employeeId).slice(0, 5).join(", ");
    await deps.alerts.send(
      buildAlert(
        "renderer",
        "warning",
        `${report.failed.length} of ${employeeIds.length} poster render(s) failed for ${date} (${timezone}): ${failedIds}${report.failed.length > 5 ? ", ..." : ""}`
      )
    );
  }
  await autoApproveAndDeliver(deps, date, report.succeeded);
  return record;
}

/**
 * Schedules one cron job per timezone group, each firing at `cronExpression`
 * local time in that specific IANA zone (not a single global run) — node-cron's
 * `timezone` option keeps this correct across DST transitions.
 */
export function scheduleDailyJobs(
  deps: SchedulerDeps,
  timezones: string[],
  cronExpression: string = DEFAULT_CRON_EXPRESSION
): ScheduledTask[] {
  return timezones.map((timezone) =>
    schedule(
      cronExpression,
      async () => {
        const date = localDateString(new Date(), timezone);
        try {
          await runDailyJob(deps, timezone, date);
        } catch (err) {
          console.error(`Daily birthday job failed for timezone ${timezone}:`, err);
          try {
            await deps.alerts?.send(
              buildAlert("scheduler", "critical", `Daily job crashed for ${date} (${timezone}): ${err instanceof Error ? err.message : String(err)}`)
            );
          } catch (alertErr) {
            console.error("Failed to send scheduler-crash alert:", alertErr);
          }
        }
      },
      { timezone }
    )
  );
}

export const DEFAULT_WATCHDOG_CRON_EXPRESSION = "0 * * * *";

/**
 * A separate hourly watchdog cron (independent of the per-timezone daily
 * jobs above) that checks for timezone groups whose expected run never
 * happened — a crashed process, a scheduler that never started, etc.
 * Detection logic (`findMissedRuns`) is pure/testable; this just wires it
 * to a recurring timer.
 */
export function scheduleMissedRunWatchdog(
  runRecords: RunRecordRepository,
  timezones: string[],
  alerts: AlertChannel,
  options: { cronExpression?: string; expectedHourLocal?: number; graceMinutes?: number } = {}
): ScheduledTask {
  return schedule(options.cronExpression ?? DEFAULT_WATCHDOG_CRON_EXPRESSION, async () => {
    try {
      const missed = await findMissedRuns(runRecords, timezones, new Date(), options);
      for (const m of missed) {
        await alerts.send(
          buildAlert("scheduler", "critical", `Missed daily run: no DailyRunRecord found for ${m.expectedDate} (${m.timezone}) past the expected run window`)
        );
      }
    } catch (err) {
      console.error("Missed-run watchdog check failed:", err);
    }
  });
}
