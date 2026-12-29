import type { PosterApproval as PrismaPosterApproval, PrismaClient } from "@prisma/client";
import { PosterApprovalNotFoundError, PosterApprovalRepository } from "./posterApprovalRepository.js";
import { AuditEntry, PosterApproval, PosterApprovalStatus } from "./posterApprovalTypes.js";

function toDomain(row: PrismaPosterApproval): PosterApproval {
  return {
    date: row.date,
    employeeId: row.employeeId,
    status: row.status as PosterApprovalStatus,
    posterPath: row.posterPath,
    auditTrail: row.auditTrail as unknown as AuditEntry[],
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Production implementation of PosterApprovalRepository, backed by Postgres via Prisma. */
export class PrismaPosterApprovalRepository implements PosterApprovalRepository {
  constructor(private readonly client: PrismaClient) {}

  async getOrCreate(date: string, employeeId: string, posterPath: string): Promise<PosterApproval> {
    const existing = await this.client.posterApproval.findUnique({ where: { date_employeeId: { date, employeeId } } });
    if (existing) return toDomain(existing);

    const entry: AuditEntry = { action: "created", actor: "system", at: new Date().toISOString() };
    const row = await this.client.posterApproval.create({
      data: { date, employeeId, status: "pending", posterPath, auditTrail: [entry] as unknown as object },
    });
    return toDomain(row);
  }

  async findByDateAndEmployee(date: string, employeeId: string): Promise<PosterApproval | null> {
    const row = await this.client.posterApproval.findUnique({ where: { date_employeeId: { date, employeeId } } });
    return row ? toDomain(row) : null;
  }

  async listByDate(date: string): Promise<PosterApproval[]> {
    const rows = await this.client.posterApproval.findMany({ where: { date }, orderBy: { employeeId: "asc" } });
    return rows.map(toDomain);
  }

  async setStatus(date: string, employeeId: string, status: "approved" | "skipped", actor: string): Promise<PosterApproval> {
    const existing = await this.client.posterApproval.findUnique({ where: { date_employeeId: { date, employeeId } } });
    if (!existing) throw new PosterApprovalNotFoundError(date, employeeId);

    const auditTrail = (existing.auditTrail as unknown as AuditEntry[]) ?? [];
    const entry: AuditEntry = { action: status, actor, at: new Date().toISOString() };
    const row = await this.client.posterApproval.update({
      where: { date_employeeId: { date, employeeId } },
      data: { status, auditTrail: [...auditTrail, entry] as unknown as object },
    });
    return toDomain(row);
  }

  async setPosterAndReset(date: string, employeeId: string, posterPath: string, actor: string): Promise<PosterApproval> {
    const existing = await this.client.posterApproval.findUnique({ where: { date_employeeId: { date, employeeId } } });
    const entry: AuditEntry = { action: "regenerated", actor, at: new Date().toISOString() };
    const auditTrail = existing ? [...((existing.auditTrail as unknown as AuditEntry[]) ?? []), entry] : [entry];

    const row = await this.client.posterApproval.upsert({
      where: { date_employeeId: { date, employeeId } },
      create: { date, employeeId, status: "pending", posterPath, auditTrail: auditTrail as unknown as object },
      update: { status: "pending", posterPath, auditTrail: auditTrail as unknown as object },
    });
    return toDomain(row);
  }
}
