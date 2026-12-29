import { PosterApprovalNotFoundError, PosterApprovalRepository } from "./posterApprovalRepository.js";
import { AuditEntry, PosterApproval } from "./posterApprovalTypes.js";

function key(date: string, employeeId: string): string {
  return `${date}::${employeeId}`;
}

export class InMemoryPosterApprovalRepository implements PosterApprovalRepository {
  private records = new Map<string, PosterApproval>();

  async getOrCreate(date: string, employeeId: string, posterPath: string): Promise<PosterApproval> {
    const existing = this.records.get(key(date, employeeId));
    if (existing) return existing;

    const created: PosterApproval = {
      date,
      employeeId,
      status: "pending",
      posterPath,
      auditTrail: [{ action: "created", actor: "system", at: new Date().toISOString() }],
      updatedAt: new Date().toISOString(),
    };
    this.records.set(key(date, employeeId), created);
    return created;
  }

  async findByDateAndEmployee(date: string, employeeId: string): Promise<PosterApproval | null> {
    return this.records.get(key(date, employeeId)) ?? null;
  }

  async listByDate(date: string): Promise<PosterApproval[]> {
    return Array.from(this.records.values()).filter((r) => r.date === date);
  }

  async setStatus(date: string, employeeId: string, status: "approved" | "skipped", actor: string): Promise<PosterApproval> {
    const existing = this.records.get(key(date, employeeId));
    if (!existing) {
      throw new PosterApprovalNotFoundError(date, employeeId);
    }
    const entry: AuditEntry = { action: status, actor, at: new Date().toISOString() };
    const updated: PosterApproval = {
      ...existing,
      status,
      auditTrail: [...existing.auditTrail, entry],
      updatedAt: entry.at,
    };
    this.records.set(key(date, employeeId), updated);
    return updated;
  }

  async setPosterAndReset(date: string, employeeId: string, posterPath: string, actor: string): Promise<PosterApproval> {
    const existing = this.records.get(key(date, employeeId));
    const entry: AuditEntry = { action: "regenerated", actor, at: new Date().toISOString() };
    const updated: PosterApproval = existing
      ? { ...existing, posterPath, status: "pending", auditTrail: [...existing.auditTrail, entry], updatedAt: entry.at }
      : { date, employeeId, posterPath, status: "pending", auditTrail: [entry], updatedAt: entry.at };
    this.records.set(key(date, employeeId), updated);
    return updated;
  }

  /** Test helper: clears all state between tests. */
  clear(): void {
    this.records.clear();
  }
}
