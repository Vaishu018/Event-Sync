import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BatchReport, RenderResult } from "./renderTypes.js";

export const DEFAULT_POSTERS_DIR = join(process.cwd(), "posters");

/**
 * `date` and `employeeId` are interpolated directly into filesystem paths.
 * Without this check, a value like `"../../etc"` would let a caller write
 * (or overwrite) files anywhere the process has access to, since
 * `path.join` happily collapses `..` segments outside `outputDir`.
 */
function assertSafePathSegment(value: string, label: string): void {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error(`Invalid ${label}: "${value}" is not a safe path segment`);
  }
}

export function ensureDateDir(outputDir: string, date: string): string {
  assertSafePathSegment(date, "date");
  const dir = join(outputDir, date);
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function posterImagePath(outputDir: string, date: string, employeeId: string): string {
  assertSafePathSegment(date, "date");
  assertSafePathSegment(employeeId, "employeeId");
  return join(outputDir, date, `${employeeId}.png`);
}

export function posterMetadataPath(outputDir: string, date: string, employeeId: string): string {
  assertSafePathSegment(date, "date");
  assertSafePathSegment(employeeId, "employeeId");
  return join(outputDir, date, `${employeeId}.json`);
}

export function manifestPath(outputDir: string, date: string): string {
  assertSafePathSegment(date, "date");
  return join(outputDir, date, "manifest.json");
}

/** Writes the per-employee audit record: employee, date, status, generated_at. */
export function writeMetadata(outputDir: string, result: RenderResult): void {
  ensureDateDir(outputDir, result.date);
  writeFileSync(
    posterMetadataPath(outputDir, result.date, result.employeeId),
    JSON.stringify(result, null, 2),
    "utf-8"
  );
}

/** Writes the batch-level manifest summarizing every employee's outcome for a date. */
export function writeManifest(outputDir: string, report: BatchReport): void {
  ensureDateDir(outputDir, report.date);
  writeFileSync(manifestPath(outputDir, report.date), JSON.stringify(report, null, 2), "utf-8");
}
