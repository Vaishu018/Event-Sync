import { RenderResult } from "./renderTypes.js";

export interface DailyRunRecord {
  id: string;
  /** Local calendar date (YYYY-MM-DD) this run covers, for `timezone`. */
  date: string;
  timezone: string;
  employeeIds: string[];
  succeeded: RenderResult[];
  failed: RenderResult[];
  createdAt: string;
}

export interface NewDailyRunRecordInput {
  date: string;
  timezone: string;
  employeeIds: string[];
  succeeded: RenderResult[];
  failed: RenderResult[];
}
