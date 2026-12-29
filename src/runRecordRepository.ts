import { DailyRunRecord, NewDailyRunRecordInput } from "./runRecordTypes.js";

export interface RunRecordRepository {
  create(input: NewDailyRunRecordInput): Promise<DailyRunRecord>;
  /** Most recent run for a date+timezone group — a manual re-run supersedes the original for lookups. */
  findByDateAndTimezone(date: string, timezone: string): Promise<DailyRunRecord | null>;
  /** All timezone groups' runs for a date, e.g. for Session 5's daily digest. */
  listByDate(date: string): Promise<DailyRunRecord[]>;
}
