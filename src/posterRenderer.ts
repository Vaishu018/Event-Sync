import { readFileSync, writeFileSync } from "node:fs";
import { runWithConcurrency } from "./concurrency.js";
import { HtmlRasterizer } from "./htmlRasterizer.js";
import { DEFAULT_POSTERS_DIR, ensureDateDir, posterImagePath, writeManifest, writeMetadata } from "./posterStorage.js";
import { PosterTemplateRepository } from "./posterTemplateRepository.js";
import { BatchReport, RenderResult } from "./renderTypes.js";
import { Employee } from "./types.js";
import { EmployeeRepository } from "./repository.js";
import { renderPosterHtml } from "./templateEngine.js";

const POSTER_WIDTH = 2000;
const POSTER_HEIGHT = 2000;

/**
 * Bridges Session 2's HTML output to stored, dated PNG posters. Each
 * employee's render is isolated: a failure is captured into its own
 * RenderResult rather than throwing, so one bad record can't abort a batch.
 */
export class PosterRenderer {
  constructor(
    private readonly repo: EmployeeRepository,
    private readonly rasterizer: HtmlRasterizer,
    private readonly outputDir: string = DEFAULT_POSTERS_DIR,
    /** When provided, an employee's own poster-template override (or the library default) is used as-is instead of auto-generating a design. Omitted entirely in tests/previews that don't wire up a poster library, preserving the original auto-generated-only behavior. */
    private readonly posterTemplateRepository?: PosterTemplateRepository
  ) {}

  /** Resolves the pre-made poster image to use for this employee, if any: their own override, else the library's default, else null (fall back to auto-generating). */
  private async resolveTemplateImagePath(employee: Employee): Promise<string | null> {
    if (!this.posterTemplateRepository) return null;
    if (employee.posterTemplateId) {
      const override = await this.posterTemplateRepository.findById(employee.posterTemplateId);
      if (override) return override.imagePath;
    }
    const fallback = await this.posterTemplateRepository.getDefault();
    return fallback?.imagePath ?? null;
  }

  async renderForEmployee(employeeId: string, date: string): Promise<RenderResult> {
    const generatedAt = new Date().toISOString();
    let result: RenderResult;
    try {
      const employee = await this.repo.findById(employeeId);
      if (!employee) {
        throw new Error(`Employee ${employeeId} not found`);
      }

      const templateImagePath = await this.resolveTemplateImagePath(employee);
      const png = templateImagePath
        ? readFileSync(templateImagePath)
        : await this.rasterizer.renderPng(renderPosterHtml(employee), { width: POSTER_WIDTH, height: POSTER_HEIGHT });

      ensureDateDir(this.outputDir, date);
      const filePath = posterImagePath(this.outputDir, date, employeeId);
      writeFileSync(filePath, png);

      result = { employeeId, date, status: "success", filePath, generatedAt };
    } catch (err) {
      result = {
        employeeId,
        date,
        status: "failed",
        filePath: null,
        error: err instanceof Error ? err.message : String(err),
        generatedAt,
      };
    }

    // Metadata writes reuse the same employeeId/date and can themselves reject
    // (e.g. an unsafe path segment) — that must never surface as a thrown
    // error out of renderForEmployee, only as a logged, non-fatal warning.
    try {
      writeMetadata(this.outputDir, result);
    } catch (metadataErr) {
      console.error(`Failed to write render metadata for employee ${employeeId}:`, metadataErr);
    }

    return result;
  }

  /**
   * Renders every given employee for a date, isolating failures, and writes
   * a batch manifest. `concurrency` (default 1, i.e. sequential) lets large
   * single-day birthday clusters render in parallel batches instead of one
   * browser page at a time — see Session 7's load test.
   */
  async renderForDate(date: string, employeeIds: string[], options?: { concurrency?: number }): Promise<BatchReport> {
    const results = await runWithConcurrency(employeeIds, (employeeId) => this.renderForEmployee(employeeId, date), {
      concurrency: options?.concurrency ?? 1,
    });

    const report: BatchReport = {
      date,
      generatedAt: new Date().toISOString(),
      succeeded: results.filter((r) => r.status === "success"),
      failed: results.filter((r) => r.status === "failed"),
    };
    try {
      writeManifest(this.outputDir, report);
    } catch (manifestErr) {
      console.error(`Failed to write render manifest for date ${date}:`, manifestErr);
    }
    return report;
  }
}
