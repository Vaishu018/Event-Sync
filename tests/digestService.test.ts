import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { InMemoryDeliveryRepository } from "../src/delivery/inMemoryDeliveryRepository.js";
import { DigestService, RegenerationFailedError } from "../src/digestService.js";
import { HtmlRasterizer, RasterizeOptions } from "../src/htmlRasterizer.js";
import { InMemoryEmployeeRepository } from "../src/inMemoryRepository.js";
import { InMemoryPosterApprovalRepository } from "../src/inMemoryPosterApprovalRepository.js";
import { InMemoryRunRecordRepository } from "../src/inMemoryRunRecordRepository.js";
import { PosterApprovalNotFoundError } from "../src/posterApprovalRepository.js";
import { PosterRenderer } from "../src/posterRenderer.js";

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

describe("DigestService", () => {
  let employeeRepo: InMemoryEmployeeRepository;
  let runRecords: InMemoryRunRecordRepository;
  let approvals: InMemoryPosterApprovalRepository;
  let outputDir: string;
  let digest: DigestService;
  let renderer: PosterRenderer;

  beforeEach(() => {
    employeeRepo = new InMemoryEmployeeRepository();
    runRecords = new InMemoryRunRecordRepository();
    approvals = new InMemoryPosterApprovalRepository();
    outputDir = mkdtempSync(join(tmpdir(), "birthdayos-digest-"));
    renderer = new PosterRenderer(employeeRepo, new FakeRasterizer(), outputDir);
    digest = new DigestService(runRecords, approvals, employeeRepo, renderer);
  });

  afterEach(() => {
    rmSync(outputDir, { recursive: true, force: true });
  });

  async function seedSuccessfulRun(date: string, timezone: string) {
    const employee = await employeeRepo.create({ fullName: "Ada Lovelace", birthdate: "1990-07-22", timezone, department: "Engineering" });
    const report = await renderer.renderForDate(date, [employee.id]);
    await runRecords.create({ date, timezone, employeeIds: [employee.id], succeeded: report.succeeded, failed: report.failed });
    return employee;
  }

  it("builds a digest entry for a successfully rendered poster, defaulting to pending", async () => {
    const employee = await seedSuccessfulRun("2026-07-22", "UTC");

    const entries = await digest.getDigestForDate("2026-07-22");

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      employeeId: employee.id,
      employeeName: "Ada Lovelace",
      department: "Engineering",
      status: "pending",
    });
    expect(entries[0]!.posterPath).toBeTruthy();
  });

  it("surfaces a failed render as a non-actionable 'failed' entry with the error message", async () => {
    const brokenRenderer = new PosterRenderer(employeeRepo, new FakeRasterizer("Broken Employee"), outputDir);
    const brokenDigest = new DigestService(runRecords, approvals, employeeRepo, brokenRenderer);
    const employee = await employeeRepo.create({ fullName: "Broken Employee", birthdate: "1990-07-22", timezone: "UTC" });
    const report = await brokenRenderer.renderForDate("2026-07-22", [employee.id]);
    await runRecords.create({ date: "2026-07-22", timezone: "UTC", employeeIds: [employee.id], succeeded: report.succeeded, failed: report.failed });

    const entries = await brokenDigest.getDigestForDate("2026-07-22");

    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ employeeId: employee.id, status: "failed", posterPath: null });
    expect(entries[0]!.error).toContain("Simulated rasterizer crash");
  });

  it("aggregates entries across multiple timezone groups' run records for the same date", async () => {
    await seedSuccessfulRun("2026-07-22", "America/New_York");
    await seedSuccessfulRun("2026-07-22", "Asia/Tokyo");

    const entries = await digest.getDigestForDate("2026-07-22");

    expect(entries).toHaveLength(2);
  });

  it("transitions pending to approved and records an audit entry", async () => {
    const employee = await seedSuccessfulRun("2026-07-22", "UTC");

    const approval = await digest.approve("2026-07-22", employee.id, "hr-admin@example.com");

    expect(approval.status).toBe("approved");
    expect(approval.auditTrail.at(-1)).toMatchObject({ action: "approved", actor: "hr-admin@example.com" });
  });

  it("transitions pending to skipped and records an audit entry", async () => {
    const employee = await seedSuccessfulRun("2026-07-22", "UTC");

    const approval = await digest.skip("2026-07-22", employee.id, "hr-admin@example.com");

    expect(approval.status).toBe("skipped");
    expect(approval.auditTrail.at(-1)).toMatchObject({ action: "skipped", actor: "hr-admin@example.com" });
  });

  it("regenerates a poster, resetting status back to pending even from approved", async () => {
    const employee = await seedSuccessfulRun("2026-07-22", "UTC");
    await digest.approve("2026-07-22", employee.id, "hr-admin@example.com");

    const approval = await digest.regenerate("2026-07-22", employee.id, "hr-admin@example.com");

    expect(approval.status).toBe("pending");
    expect(approval.auditTrail.at(-1)).toMatchObject({ action: "regenerated", actor: "hr-admin@example.com" });
    // full pending -> approved -> regenerated(pending) chain preserved in order
    expect(approval.auditTrail.map((e) => e.action)).toEqual(["created", "approved", "regenerated"]);
  });

  it("throws RegenerationFailedError without mutating existing state when the re-render itself fails", async () => {
    const brokenRenderer = new PosterRenderer(employeeRepo, new FakeRasterizer("Ada Lovelace"), outputDir);
    const brokenDigest = new DigestService(runRecords, approvals, employeeRepo, brokenRenderer);
    const employee = await seedSuccessfulRun("2026-07-22", "UTC");
    const before = await approvals.findByDateAndEmployee("2026-07-22", employee.id);

    await expect(brokenDigest.regenerate("2026-07-22", employee.id, "hr-admin@example.com")).rejects.toThrow(RegenerationFailedError);

    const after = await approvals.findByDateAndEmployee("2026-07-22", employee.id);
    expect(after).toEqual(before);
  });

  it("throws PosterApprovalNotFoundError when approving an employee with no rendered poster", async () => {
    await expect(digest.approve("2026-07-22", "nonexistent-id", "hr-admin@example.com")).rejects.toThrow(PosterApprovalNotFoundError);
  });

  it("only includes explicitly approved posters as eligible for delivery", async () => {
    const employeeA = await employeeRepo.create({ fullName: "Approve Me", birthdate: "1990-07-22", timezone: "UTC" });
    const employeeB = await employeeRepo.create({ fullName: "Skip Me", birthdate: "1990-07-22", timezone: "UTC" });
    const report = await renderer.renderForDate("2026-07-22", [employeeA.id, employeeB.id]);
    await runRecords.create({ date: "2026-07-22", timezone: "UTC", employeeIds: [employeeA.id, employeeB.id], succeeded: report.succeeded, failed: report.failed });
    await digest.getDigestForDate("2026-07-22"); // populates pending approvals
    await digest.approve("2026-07-22", employeeA.id, "hr-admin@example.com");
    await digest.skip("2026-07-22", employeeB.id, "hr-admin@example.com");

    const eligible = await digest.listApprovedForDate("2026-07-22");

    expect(eligible.map((a) => a.employeeId)).toEqual([employeeA.id]);
  });

  it("does not create duplicate approval records across repeated digest fetches", async () => {
    const employee = await seedSuccessfulRun("2026-07-22", "UTC");

    await digest.getDigestForDate("2026-07-22");
    await digest.approve("2026-07-22", employee.id, "hr-admin@example.com");
    const entries = await digest.getDigestForDate("2026-07-22"); // second fetch must not reset to pending

    expect(entries).toHaveLength(1);
    expect(entries[0]!.status).toBe("approved");
  });

  it("returns an empty deliveries array when no DeliveryRepository is wired in", async () => {
    await seedSuccessfulRun("2026-07-22", "UTC");
    const entries = await digest.getDigestForDate("2026-07-22");
    expect(entries[0]!.deliveries).toEqual([]);
  });

  it("surfaces Session 6 delivery outcomes (including failures) on the matching digest entry", async () => {
    const deliveries = new InMemoryDeliveryRepository();
    const digestWithDeliveries = new DigestService(runRecords, approvals, employeeRepo, renderer, deliveries);
    const employee = await seedSuccessfulRun("2026-07-22", "UTC");

    await deliveries.create({ date: "2026-07-22", employeeId: employee.id, channel: "slack", status: "sent", attempts: 1, sentAt: new Date().toISOString() });
    await deliveries.create({ date: "2026-07-22", employeeId: employee.id, channel: "email", status: "failed", error: "SMTP timeout", attempts: 3, sentAt: new Date().toISOString() });

    const entries = await digestWithDeliveries.getDigestForDate("2026-07-22");

    expect(entries).toHaveLength(1);
    expect(entries[0]!.deliveries).toHaveLength(2);
    const emailDelivery = entries[0]!.deliveries.find((d) => d.channel === "email");
    expect(emailDelivery).toMatchObject({ status: "failed", error: "SMTP timeout" });
  });
});
