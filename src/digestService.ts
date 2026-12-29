import { DeliveryRepository } from "./delivery/deliveryRepository.js";
import { DeliveryRecord } from "./delivery/deliveryTypes.js";
import { AuditEntry, PosterApproval } from "./posterApprovalTypes.js";
import { PosterApprovalNotFoundError, PosterApprovalRepository } from "./posterApprovalRepository.js";
import { PosterRenderer } from "./posterRenderer.js";
import { EmployeeRepository } from "./repository.js";
import { RunRecordRepository } from "./runRecordRepository.js";

export class RegenerationFailedError extends Error {
  constructor(date: string, employeeId: string, cause: string) {
    super(`Regeneration failed for date=${date} employeeId=${employeeId}: ${cause}`);
    this.name = "RegenerationFailedError";
  }
}

export type DigestEntryStatus = "pending" | "approved" | "skipped" | "failed" | "deleted";

export interface DigestEntry {
  date: string;
  employeeId: string;
  employeeName: string;
  department: string | null;
  status: DigestEntryStatus;
  posterPath: string | null;
  error?: string;
  auditTrail: AuditEntry[];
  /** Per-channel delivery outcomes (Session 6) — empty until a delivery has been attempted. */
  deliveries: DeliveryRecord[];
}

/**
 * The human review checkpoint between Session 4 (posters generated) and
 * Session 6 (posters delivered) — per PRD, v1 never auto-sends. Reads
 * Session 4's DailyRunRecords to build the digest and lazily creates a
 * pending PosterApproval for every successfully rendered poster. Optionally
 * attaches Session 6's per-channel delivery outcomes so a delivery failure
 * is visible to HR rather than a silent drop.
 */
export class DigestService {
  constructor(
    private readonly runRecords: RunRecordRepository,
    private readonly approvals: PosterApprovalRepository,
    private readonly employees: EmployeeRepository,
    private readonly renderer: PosterRenderer,
    private readonly deliveries?: DeliveryRepository
  ) {}

  async getDigestForDate(date: string): Promise<DigestEntry[]> {
    const runs = await this.runRecords.listByDate(date);
    const entries: DigestEntry[] = [];
    const seen = new Set<string>();

    for (const run of runs) {
      for (const success of run.succeeded) {
        if (seen.has(success.employeeId) || !success.filePath) continue;
        seen.add(success.employeeId);
        const approval = await this.approvals.getOrCreate(date, success.employeeId, success.filePath);
        if (approval.status === "deleted") continue;
        entries.push(await this.toDigestEntry(approval));
      }
      for (const failure of run.failed) {
        if (seen.has(failure.employeeId)) continue;
        seen.add(failure.employeeId);
        const employee = await this.employees.findById(failure.employeeId);
        entries.push({
          date,
          employeeId: failure.employeeId,
          employeeName: employee?.fullName ?? "(unknown employee)",
          department: employee?.department ?? null,
          status: "failed",
          posterPath: null,
          error: failure.error,
          auditTrail: [],
          deliveries: [],
        });
      }
    }
    return entries;
  }

  /**
   * Approve/skip work directly off Session 4's run records rather than
   * requiring `getDigestForDate` to have been called first — an API
   * consumer calling POST .../approve without ever having done GET
   * /digest/:date shouldn't hit a spurious "not found".
   */
  async approve(date: string, employeeId: string, actor: string): Promise<PosterApproval> {
    await this.ensureApprovalExists(date, employeeId);
    return this.approvals.setStatus(date, employeeId, "approved", actor);
  }

  async skip(date: string, employeeId: string, actor: string): Promise<PosterApproval> {
    await this.ensureApprovalExists(date, employeeId);
    return this.approvals.setStatus(date, employeeId, "skipped", actor);
  }

  /** Hides this entry from the digest (e.g. a stale test/leftover card); the poster file and history aren't touched, so it's a soft hide, not a hard delete. */
  async deleteEntry(date: string, employeeId: string, actor: string): Promise<PosterApproval> {
    await this.ensureApprovalExists(date, employeeId);
    return this.approvals.setStatus(date, employeeId, "deleted", actor);
  }

  /** Re-renders the poster (e.g. after a photo/data fix) and resets status back to pending. */
  async regenerate(date: string, employeeId: string, actor: string): Promise<PosterApproval> {
    const result = await this.renderer.renderForEmployee(employeeId, date);
    if (result.status === "failed" || !result.filePath) {
      throw new RegenerationFailedError(date, employeeId, result.error ?? "unknown error");
    }
    return this.approvals.setPosterAndReset(date, employeeId, result.filePath, actor);
  }

  /** Posters eligible for Session 6 delivery — explicit approval only, per PRD (no unattended auto-send). */
  async listApprovedForDate(date: string): Promise<PosterApproval[]> {
    const all = await this.approvals.listByDate(date);
    return all.filter((a) => a.status === "approved");
  }

  private async ensureApprovalExists(date: string, employeeId: string): Promise<void> {
    const existing = await this.approvals.findByDateAndEmployee(date, employeeId);
    if (existing) return;

    const runs = await this.runRecords.listByDate(date);
    const success = runs.flatMap((run) => run.succeeded).find((r) => r.employeeId === employeeId);
    if (!success?.filePath) {
      throw new PosterApprovalNotFoundError(date, employeeId);
    }
    await this.approvals.getOrCreate(date, employeeId, success.filePath);
  }

  private async toDigestEntry(approval: PosterApproval): Promise<DigestEntry> {
    const employee = await this.employees.findById(approval.employeeId);
    const deliveries = this.deliveries
      ? await this.deliveries.listByDateAndEmployee(approval.date, approval.employeeId)
      : [];
    return {
      date: approval.date,
      employeeId: approval.employeeId,
      employeeName: employee?.fullName ?? "(unknown employee)",
      department: employee?.department ?? null,
      status: approval.status,
      posterPath: approval.posterPath,
      auditTrail: approval.auditTrail,
      deliveries,
    };
  }
}
