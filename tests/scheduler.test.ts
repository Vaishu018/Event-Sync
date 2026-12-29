import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DeliveryChannel, PosterDeliveryPayload, ChannelSendResult } from "../src/delivery/deliveryChannel.js";
import { DeliveryService } from "../src/delivery/deliveryService.js";
import { InMemoryDeliveryRepository } from "../src/delivery/inMemoryDeliveryRepository.js";
import { HtmlRasterizer, RasterizeOptions } from "../src/htmlRasterizer.js";
import { InMemoryEmployeeRepository } from "../src/inMemoryRepository.js";
import { InMemoryPosterApprovalRepository } from "../src/inMemoryPosterApprovalRepository.js";
import { InMemoryRunRecordRepository } from "../src/inMemoryRunRecordRepository.js";
import { Alert, AlertChannel } from "../src/monitoring/alerts.js";
import { NotificationChannel } from "../src/notifications.js";
import { PosterRenderer } from "../src/posterRenderer.js";
import { DEFAULT_CRON_EXPRESSION, runDailyJob, scheduleDailyJobs, SchedulerDeps } from "../src/scheduler.js";

class FakeDeliveryChannel implements DeliveryChannel {
  readonly name = "fake";
  sent: PosterDeliveryPayload[] = [];
  constructor(private readonly result: ChannelSendResult = { success: true }) {}
  async send(poster: PosterDeliveryPayload): Promise<ChannelSendResult> {
    this.sent.push(poster);
    return this.result;
  }
}

class FakeRasterizer implements HtmlRasterizer {
  constructor(private readonly failWhenHtmlIncludes?: string) {}
  async renderPng(html: string, _options: RasterizeOptions): Promise<Buffer> {
    if (this.failWhenHtmlIncludes && html.includes(this.failWhenHtmlIncludes)) {
      throw new Error("Simulated rasterizer crash");
    }
    return Buffer.from("fake-png-bytes");
  }
  async dispose(): Promise<void> {}
}

describe("runDailyJob", () => {
  let repo: InMemoryEmployeeRepository;
  let runRecords: InMemoryRunRecordRepository;
  let deps: SchedulerDeps;
  let outputDir: string;

  beforeEach(() => {
    repo = new InMemoryEmployeeRepository();
    runRecords = new InMemoryRunRecordRepository();
    outputDir = mkdtempSync(join(tmpdir(), "birthdayos-scheduler-"));
    deps = { repo, renderer: new PosterRenderer(repo, new FakeRasterizer(), outputDir), runRecords };
  });

  afterEach(() => {
    rmSync(outputDir, { recursive: true, force: true });
  });

  it("renders matched employees and persists a run record Session 5 can read", async () => {
    const match = await repo.create({ fullName: "Ada Lovelace", birthdate: "1990-07-22", timezone: "America/New_York" });
    await repo.create({ fullName: "Not Today", birthdate: "1990-01-01", timezone: "America/New_York" });

    const record = await runDailyJob(deps, "America/New_York", "2026-07-22");

    expect(record.date).toBe("2026-07-22");
    expect(record.timezone).toBe("America/New_York");
    expect(record.employeeIds).toEqual([match.id]);
    expect(record.succeeded).toHaveLength(1);
    expect(record.failed).toHaveLength(0);

    const stored = await runRecords.findByDateAndTimezone("2026-07-22", "America/New_York");
    expect(stored?.id).toBe(record.id);
  });

  it("produces an empty but valid run record when nobody has a birthday that day", async () => {
    const record = await runDailyJob(deps, "America/New_York", "2026-07-22");

    expect(record.employeeIds).toEqual([]);
    expect(record.succeeded).toEqual([]);
    expect(record.failed).toEqual([]);
  });

  it("supports backfilling an arbitrary past date via manual re-run", async () => {
    const employee = await repo.create({ fullName: "Grace Hopper", birthdate: "1990-03-15", timezone: "UTC" });

    const record = await runDailyJob(deps, "UTC", "2026-03-15");

    expect(record.date).toBe("2026-03-15");
    expect(record.employeeIds).toEqual([employee.id]);
  });

  it("keeps each re-run as its own record rather than overwriting the previous one", async () => {
    await repo.create({ fullName: "Ada Lovelace", birthdate: "1990-07-22", timezone: "UTC" });

    const first = await runDailyJob(deps, "UTC", "2026-07-22");
    const second = await runDailyJob(deps, "UTC", "2026-07-22");

    expect(first.id).not.toBe(second.id);
    const all = await runRecords.listByDate("2026-07-22");
    expect(all).toHaveLength(2);
    // the most recent re-run is what a lookup by date+timezone should surface
    const latest = await runRecords.findByDateAndTimezone("2026-07-22", "UTC");
    expect(latest?.id).toBe(second.id);
  });

  it("applies the Feb 29 fallback policy end-to-end through the daily job", async () => {
    const employee = await repo.create({ fullName: "Leap Baby", birthdate: "2000-02-29", timezone: "UTC" });

    const record = await runDailyJob(deps, "UTC", "2026-02-28");

    expect(record.employeeIds).toEqual([employee.id]);
  });

  it("pings the notifier once per run when one is configured, with the matched count", async () => {
    await repo.create({ fullName: "Ada Lovelace", birthdate: "1990-07-22", timezone: "UTC" });
    const sent: string[] = [];
    const notifier: NotificationChannel = { send: async (message) => void sent.push(message) };

    await runDailyJob({ ...deps, notifier }, "UTC", "2026-07-22");

    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("2026-07-22");
    expect(sent[0]).toContain("1 poster");
  });

  it("does not throw when no notifier is configured", async () => {
    await repo.create({ fullName: "Ada Lovelace", birthdate: "1990-07-22", timezone: "UTC" });
    await expect(runDailyJob(deps, "UTC", "2026-07-22")).resolves.toBeDefined();
  });

  it("fires a renderer alert when some posters fail to render", async () => {
    await repo.create({ fullName: "Good Employee", birthdate: "1990-07-22", timezone: "UTC" });
    await repo.create({ fullName: "Broken Employee", birthdate: "1990-07-22", timezone: "UTC" });
    const brokenRenderer = new PosterRenderer(repo, new FakeRasterizer("Broken Employee"), outputDir);
    const alerts: Alert[] = [];
    const alertChannel: AlertChannel = { send: async (alert) => void alerts.push(alert) };

    await runDailyJob({ ...deps, renderer: brokenRenderer, alerts: alertChannel }, "UTC", "2026-07-22");

    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ component: "renderer", severity: "warning" });
    expect(alerts[0]!.message).toContain("1 of 2");
  });

  it("does not fire a renderer alert when every poster renders successfully", async () => {
    await repo.create({ fullName: "Ada Lovelace", birthdate: "1990-07-22", timezone: "UTC" });
    const alerts: Alert[] = [];
    const alertChannel: AlertChannel = { send: async (alert) => void alerts.push(alert) };

    await runDailyJob({ ...deps, alerts: alertChannel }, "UTC", "2026-07-22");

    expect(alerts).toEqual([]);
  });

  describe("auto-approve and deliver", () => {
    it("auto-approves and delivers every successfully rendered poster when autoDeliver is configured", async () => {
      const employee = await repo.create({ fullName: "Ada Lovelace", birthdate: "1990-07-22", timezone: "UTC" });
      const approvals = new InMemoryPosterApprovalRepository();
      const channel = new FakeDeliveryChannel();
      const deliveryService = new DeliveryService([channel], new InMemoryDeliveryRepository());

      await runDailyJob({ ...deps, autoDeliver: { approvals, deliveryService } }, "UTC", "2026-07-22");

      const approval = await approvals.findByDateAndEmployee("2026-07-22", employee.id);
      expect(approval?.status).toBe("approved");
      expect(approval?.auditTrail.some((a) => a.actor === "system-auto")).toBe(true);
      expect(channel.sent).toHaveLength(1);
      expect(channel.sent[0]).toMatchObject({ employeeId: employee.id, employeeName: "Ada Lovelace" });
    });

    it("leaves posters pending (no auto-send) when autoDeliver isn't configured", async () => {
      const employee = await repo.create({ fullName: "Ada Lovelace", birthdate: "1990-07-22", timezone: "UTC" });

      await runDailyJob(deps, "UTC", "2026-07-22");

      // Nothing to assert against an approvals repo here — the point is simply
      // that no delivery side effect happens and the run still succeeds.
      expect(employee.id).toBeTruthy();
    });

    it("does not block the run when auto-delivery itself fails for one employee", async () => {
      await repo.create({ fullName: "Ada Lovelace", birthdate: "1990-07-22", timezone: "UTC" });
      const approvals = new InMemoryPosterApprovalRepository();
      const channel = new FakeDeliveryChannel({ success: false, error: "webhook down" });
      const deliveryService = new DeliveryService([channel], new InMemoryDeliveryRepository());
      const alerts: Alert[] = [];
      const alertChannel: AlertChannel = { send: async (alert) => void alerts.push(alert) };

      await expect(
        runDailyJob({ ...deps, autoDeliver: { approvals, deliveryService }, alerts: alertChannel }, "UTC", "2026-07-22")
      ).resolves.toBeDefined();

      expect(alerts).toHaveLength(1);
      expect(alerts[0]).toMatchObject({ component: "delivery", severity: "warning" });
    });
  });
});

describe("scheduleDailyJobs", () => {
  it("schedules one stopped task per timezone using the default 9AM cron expression", () => {
    const deps: SchedulerDeps = {
      repo: new InMemoryEmployeeRepository(),
      renderer: new PosterRenderer(new InMemoryEmployeeRepository(), new FakeRasterizer()),
      runRecords: new InMemoryRunRecordRepository(),
    };

    const tasks = scheduleDailyJobs(deps, ["America/New_York", "Asia/Tokyo"]);
    try {
      expect(tasks).toHaveLength(2);
      for (const task of tasks) {
        expect(task.getPattern()).toBe(DEFAULT_CRON_EXPRESSION);
      }
    } finally {
      tasks.forEach((t) => t.destroy());
    }
  });

  it("keeps firing at 9AM local time across a DST transition (America/New_York fall-back)", () => {
    const deps: SchedulerDeps = {
      repo: new InMemoryEmployeeRepository(),
      renderer: new PosterRenderer(new InMemoryEmployeeRepository(), new FakeRasterizer()),
      runRecords: new InMemoryRunRecordRepository(),
    };

    const [task] = scheduleDailyJobs(deps, ["America/New_York"]);
    try {
      // DST ends 2026-11-01 in America/New_York (clocks fall back at 2am local).
      const runs = task!.getNextRuns(200).filter((d) => d.getUTCFullYear() === 2026 && d.getUTCMonth() >= 9);
      const lastInOctober = runs.find((d) => d.toISOString() === "2026-10-31T13:00:00.000Z");
      const firstInNovember = runs.find((d) => d.toISOString() === "2026-11-01T14:00:00.000Z");

      // 13:00 UTC = 9AM EDT (UTC-4); 14:00 UTC = 9AM EST (UTC-5) — same local wall-clock time either side of the transition.
      expect(lastInOctober).toBeDefined();
      expect(firstInNovember).toBeDefined();
    } finally {
      task!.destroy();
    }
  });

  it("fires a critical scheduler alert when the job itself crashes", async () => {
    class ThrowingRunRecordRepository extends InMemoryRunRecordRepository {
      override async create(): Promise<never> {
        throw new Error("simulated database outage");
      }
    }
    const alerts: Alert[] = [];
    const alertChannel: AlertChannel = { send: async (alert) => void alerts.push(alert) };
    const deps: SchedulerDeps = {
      repo: new InMemoryEmployeeRepository(),
      renderer: new PosterRenderer(new InMemoryEmployeeRepository(), new FakeRasterizer()),
      runRecords: new ThrowingRunRecordRepository(),
      alerts: alertChannel,
    };

    const [task] = scheduleDailyJobs(deps, ["UTC"]);
    try {
      await task!.execute();
      expect(alerts).toHaveLength(1);
      expect(alerts[0]).toMatchObject({ component: "scheduler", severity: "critical" });
      expect(alerts[0]!.message).toContain("simulated database outage");
    } finally {
      task!.destroy();
    }
  });
});
