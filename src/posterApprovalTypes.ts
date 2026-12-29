export type PosterApprovalStatus = "pending" | "approved" | "skipped" | "deleted";

export interface AuditEntry {
  action: "created" | "approved" | "skipped" | "regenerated" | "deleted";
  actor: string;
  at: string;
}

/**
 * Tracks HR's review state for one employee's poster on one date. Only
 * created for *successfully rendered* posters — a render that failed
 * (Session 3 isolation) has nothing to approve, so it never gets one of
 * these; it's surfaced in the digest directly from the RenderResult instead.
 */
export interface PosterApproval {
  date: string;
  employeeId: string;
  status: PosterApprovalStatus;
  posterPath: string;
  auditTrail: AuditEntry[];
  updatedAt: string;
}
