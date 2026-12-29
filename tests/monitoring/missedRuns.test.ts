import { describe, expect, it } from "vitest";
import { InMemoryRunRecordRepository } from "../../src/inMemoryRunRecordRepository.js";
import { findMissedRuns } from "../../src/monitoring/missedRuns.js";

describe("findMissedRuns", () => {
  it("does not flag a timezone that already has a run record for today", async () => {
    const runRecords = new InMemoryRunRecordRepository();
    await runRecords.create({ date: "2026-07-22", timezone: "UTC", employeeIds: [], succeeded: [], failed: [] });
    const now = new Date("2026-07-22T14:00:00Z"); // 14:00 UTC, well past 9am + grace

    const missed = await findMissedRuns(runRecords, ["UTC"], now);

    expect(missed).toEqual([]);
  });

  it("flags a timezone with no run record once the grace period has elapsed", async () => {
    const runRecords = new InMemoryRunRecordRepository();
    const now = new Date("2026-07-22T14:00:00Z"); // 14:00 UTC = well past 9:00 + 120min grace

    const missed = await findMissedRuns(runRecords, ["UTC"], now);

    expect(missed).toEqual([{ timezone: "UTC", expectedDate: "2026-07-22" }]);
  });

  it("does not flag a timezone before the grace period has elapsed, even with no run record", async () => {
    const runRecords = new InMemoryRunRecordRepository();
    const now = new Date("2026-07-22T10:00:00Z"); // 10:00 UTC = only 1hr after 9am, grace is 120min

    const missed = await findMissedRuns(runRecords, ["UTC"], now);

    expect(missed).toEqual([]);
  });

  it("checks each timezone independently using its own local time", async () => {
    const runRecords = new InMemoryRunRecordRepository();
    // 2026-07-22T12:00:00Z: Asia/Tokyo (UTC+9) is 21:00 local -- well past the 9am+grace
    // deadline, so it should be flagged. America/Los_Angeles (PDT, UTC-7) is 05:00 local --
    // before 9am, so it should not be flagged yet even with no run record.
    const now = new Date("2026-07-22T12:00:00Z");

    const missed = await findMissedRuns(runRecords, ["Asia/Tokyo", "America/Los_Angeles"], now);

    const timezones = missed.map((m) => m.timezone);
    expect(timezones).toContain("Asia/Tokyo");
    expect(timezones).not.toContain("America/Los_Angeles");
  });

  it("respects custom expectedHourLocal and graceMinutes options", async () => {
    const runRecords = new InMemoryRunRecordRepository();
    const now = new Date("2026-07-22T13:00:00Z"); // 13:00 UTC

    // with a 12:00 expected hour and 0 grace, 13:00 is past deadline -> missed
    const missedStrict = await findMissedRuns(runRecords, ["UTC"], now, { expectedHourLocal: 12, graceMinutes: 0 });
    expect(missedStrict).toHaveLength(1);

    // with a 12:00 expected hour and 120min grace, deadline is 14:00 -> not yet missed
    const missedLenient = await findMissedRuns(runRecords, ["UTC"], now, { expectedHourLocal: 12, graceMinutes: 120 });
    expect(missedLenient).toHaveLength(0);
  });
});
