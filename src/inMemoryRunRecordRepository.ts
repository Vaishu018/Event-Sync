import { randomUUID } from "node:crypto";
import { RunRecordRepository } from "./runRecordRepository.js";
import { DailyRunRecord, NewDailyRunRecordInput } from "./runRecordTypes.js";

/** In-memory RunRecordRepository for unit tests and local development. */
export class InMemoryRunRecordRepository implements RunRecordRepository {
  private records: DailyRunRecord[] = [];

  async create(input: NewDailyRunRecordInput): Promise<DailyRunRecord> {
    const record: DailyRunRecord = {
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      ...input,
    };
    this.records.push(record);
    return record;
  }

  async findByDateAndTimezone(date: string, timezone: string): Promise<DailyRunRecord | null> {
    const matches = this.records.filter((r) => r.date === date && r.timezone === timezone);
    return matches.length > 0 ? matches[matches.length - 1]! : null;
  }

  async listByDate(date: string): Promise<DailyRunRecord[]> {
    return this.records.filter((r) => r.date === date);
  }

  /** Test helper: clears all state between tests. */
  clear(): void {
    this.records = [];
  }
}
