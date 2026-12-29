import type { DailyRunRecord as PrismaDailyRunRecord, PrismaClient } from "@prisma/client";
import { RenderResult } from "./renderTypes.js";
import { RunRecordRepository } from "./runRecordRepository.js";
import { DailyRunRecord, NewDailyRunRecordInput } from "./runRecordTypes.js";

function toDomain(row: PrismaDailyRunRecord): DailyRunRecord {
  return {
    id: row.id,
    date: row.date,
    timezone: row.timezone,
    employeeIds: row.employeeIds,
    succeeded: row.succeeded as unknown as RenderResult[],
    failed: row.failed as unknown as RenderResult[],
    createdAt: row.createdAt.toISOString(),
  };
}

/** Production implementation of RunRecordRepository, backed by Postgres via Prisma. */
export class PrismaRunRecordRepository implements RunRecordRepository {
  constructor(private readonly client: PrismaClient) {}

  async create(input: NewDailyRunRecordInput): Promise<DailyRunRecord> {
    const row = await this.client.dailyRunRecord.create({
      data: {
        date: input.date,
        timezone: input.timezone,
        employeeIds: input.employeeIds,
        succeeded: input.succeeded as unknown as object,
        failed: input.failed as unknown as object,
      },
    });
    return toDomain(row);
  }

  async findByDateAndTimezone(date: string, timezone: string): Promise<DailyRunRecord | null> {
    const row = await this.client.dailyRunRecord.findFirst({
      where: { date, timezone },
      orderBy: { createdAt: "desc" },
    });
    return row ? toDomain(row) : null;
  }

  async listByDate(date: string): Promise<DailyRunRecord[]> {
    const rows = await this.client.dailyRunRecord.findMany({
      where: { date },
      orderBy: { timezone: "asc" },
    });
    return rows.map(toDomain);
  }
}
