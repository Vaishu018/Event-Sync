import { localDateString, localHourMinute } from "../birthdayDetection.js";
import { RunRecordRepository } from "../runRecordRepository.js";

export interface MissedRun {
  timezone: string;
  expectedDate: string;
}

/**
 * Flags timezone groups that should have run today (local time is already
 * past `expectedHourLocal` + `graceMinutes`) but have no DailyRunRecord for
 * today — the "missed scheduler run" signal from PRD §8/§9. Pure and
 * testable: pass any `now`, no real clock/cron dependency.
 */
export async function findMissedRuns(
  runRecords: RunRecordRepository,
  timezones: string[],
  now: Date,
  options: { expectedHourLocal?: number; graceMinutes?: number } = {}
): Promise<MissedRun[]> {
  const expectedHourLocal = options.expectedHourLocal ?? 9;
  const graceMinutes = options.graceMinutes ?? 120;
  const deadlineMinutes = expectedHourLocal * 60 + graceMinutes;

  const missed: MissedRun[] = [];
  for (const timezone of timezones) {
    const { hour, minute } = localHourMinute(now, timezone);
    if (hour * 60 + minute < deadlineMinutes) continue; // grace period hasn't elapsed yet today

    const today = localDateString(now, timezone);
    const record = await runRecords.findByDateAndTimezone(today, timezone);
    if (!record) {
      missed.push({ timezone, expectedDate: today });
    }
  }
  return missed;
}
