import { PosterApproval } from "./posterApprovalTypes.js";

export class PosterApprovalNotFoundError extends Error {
  constructor(date: string, employeeId: string) {
    super(`No poster approval record for date=${date} employeeId=${employeeId}`);
    this.name = "PosterApprovalNotFoundError";
  }
}

export interface PosterApprovalRepository {
  /** Creates a pending record if one doesn't exist yet; otherwise returns the existing record unchanged. */
  getOrCreate(date: string, employeeId: string, posterPath: string): Promise<PosterApproval>;
  findByDateAndEmployee(date: string, employeeId: string): Promise<PosterApproval | null>;
  listByDate(date: string): Promise<PosterApproval[]>;
  /** Approve/skip/delete an existing record; throws if no record exists for date+employeeId. "deleted" hides it from the digest without removing history. */
  setStatus(date: string, employeeId: string, status: "approved" | "skipped" | "deleted", actor: string): Promise<PosterApproval>;
  /** Used by "regenerate": always overwrites posterPath and resets status to pending, creating the record if needed. */
  setPosterAndReset(date: string, employeeId: string, posterPath: string, actor: string): Promise<PosterApproval>;
}
