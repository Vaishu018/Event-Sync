export type RenderStatus = "success" | "failed";

export interface RenderResult {
  employeeId: string;
  /** ISO date string, YYYY-MM-DD. */
  date: string;
  status: RenderStatus;
  filePath: string | null;
  error?: string;
  generatedAt: string;
}

export interface BatchReport {
  date: string;
  generatedAt: string;
  succeeded: RenderResult[];
  failed: RenderResult[];
}
