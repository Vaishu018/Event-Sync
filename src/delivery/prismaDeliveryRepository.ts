import type { DeliveryRecord as PrismaDeliveryRecord, PrismaClient } from "@prisma/client";
import { DeliveryRepository } from "./deliveryRepository.js";
import { DeliveryRecord, DeliveryStatus } from "./deliveryTypes.js";

function toDomain(row: PrismaDeliveryRecord): DeliveryRecord {
  return {
    date: row.date,
    employeeId: row.employeeId,
    channel: row.channel,
    status: row.status as DeliveryStatus,
    error: row.error ?? undefined,
    attempts: row.attempts,
    sentAt: row.sentAt.toISOString(),
  };
}

/** Production implementation of DeliveryRepository, backed by Postgres via Prisma. */
export class PrismaDeliveryRepository implements DeliveryRepository {
  constructor(private readonly client: PrismaClient) {}

  async create(record: DeliveryRecord): Promise<DeliveryRecord> {
    const row = await this.client.deliveryRecord.create({
      data: {
        date: record.date,
        employeeId: record.employeeId,
        channel: record.channel,
        status: record.status,
        error: record.error ?? null,
        attempts: record.attempts,
      },
    });
    return toDomain(row);
  }

  async listByDateAndEmployee(date: string, employeeId: string): Promise<DeliveryRecord[]> {
    const rows = await this.client.deliveryRecord.findMany({ where: { date, employeeId }, orderBy: { sentAt: "asc" } });
    return rows.map(toDomain);
  }

  async listByDate(date: string): Promise<DeliveryRecord[]> {
    const rows = await this.client.deliveryRecord.findMany({ where: { date }, orderBy: { sentAt: "asc" } });
    return rows.map(toDomain);
  }
}
