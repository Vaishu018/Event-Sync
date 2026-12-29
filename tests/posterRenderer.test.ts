import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HtmlRasterizer, RasterizeOptions } from "../src/htmlRasterizer.js";
import { InMemoryEmployeeRepository } from "../src/inMemoryRepository.js";
import { InMemoryPosterTemplateRepository } from "../src/inMemoryPosterTemplateRepository.js";
import { PosterRenderer } from "../src/posterRenderer.js";
import { manifestPath, posterImagePath, posterMetadataPath } from "../src/posterStorage.js";

/**
 * Fake rasterizer standing in for Playwright in unit tests: instant, and can
 * be told to fail whenever the HTML mentions a specific name, so tests can
 * force a deterministic per-employee failure without a real browser.
 */
class FakeRasterizer implements HtmlRasterizer {
  constructor(private readonly failWhenHtmlIncludes?: string) {}
  disposed = false;

  async renderPng(html: string, _options: RasterizeOptions): Promise<Buffer> {
    if (this.failWhenHtmlIncludes && html.includes(this.failWhenHtmlIncludes)) {
      throw new Error("Simulated rasterizer crash");
    }
    return Buffer.from("fake-png-bytes");
  }

  async dispose(): Promise<void> {
    this.disposed = true;
  }
}

describe("PosterRenderer", () => {
  let repo: InMemoryEmployeeRepository;
  let outputDir: string;

  beforeEach(() => {
    repo = new InMemoryEmployeeRepository();
    outputDir = mkdtempSync(join(tmpdir(), "birthdayos-posters-"));
  });

  afterEach(() => {
    rmSync(outputDir, { recursive: true, force: true });
  });

  it("renders a poster and writes image + metadata for a successful employee", async () => {
    const employee = await repo.create({
      fullName: "Ada Lovelace",
      birthdate: "1990-01-01",
      timezone: "UTC",
      department: "Engineering",
    });

    const renderer = new PosterRenderer(repo, new FakeRasterizer(), outputDir);
    const result = await renderer.renderForEmployee(employee.id, "2026-07-22");

    expect(result.status).toBe("success");
    expect(result.filePath).toBe(posterImagePath(outputDir, "2026-07-22", employee.id));
    expect(existsSync(result.filePath!)).toBe(true);

    const metadataRaw = readFileSync(posterMetadataPath(outputDir, "2026-07-22", employee.id), "utf-8");
    const metadata = JSON.parse(metadataRaw);
    expect(metadata).toMatchObject({ employeeId: employee.id, date: "2026-07-22", status: "success" });
  });

  it("records a failed status without throwing when the employee does not exist", async () => {
    const renderer = new PosterRenderer(repo, new FakeRasterizer(), outputDir);
    const result = await renderer.renderForEmployee("nonexistent-id", "2026-07-22");

    expect(result.status).toBe("failed");
    expect(result.filePath).toBeNull();
    expect(result.error).toContain("not found");
  });

  it("isolates a single rendering failure so the rest of the batch still succeeds", async () => {
    const good1 = await repo.create({ fullName: "Grace Hopper", birthdate: "1990-01-01", timezone: "UTC" });
    const broken = await repo.create({ fullName: "Broken Employee", birthdate: "1990-01-01", timezone: "UTC" });
    const good2 = await repo.create({ fullName: "Katherine Johnson", birthdate: "1990-01-01", timezone: "UTC" });

    const renderer = new PosterRenderer(repo, new FakeRasterizer("Broken Employee"), outputDir);
    const report = await renderer.renderForDate("2026-07-22", [good1.id, broken.id, good2.id]);

    expect(report.succeeded.map((r) => r.employeeId).sort()).toEqual([good1.id, good2.id].sort());
    expect(report.failed.map((r) => r.employeeId)).toEqual([broken.id]);
    expect(report.failed[0]?.error).toContain("Simulated rasterizer crash");

    // the successful renders must exist on disk despite the failure in between
    expect(existsSync(posterImagePath(outputDir, "2026-07-22", good1.id))).toBe(true);
    expect(existsSync(posterImagePath(outputDir, "2026-07-22", good2.id))).toBe(true);
    expect(existsSync(posterImagePath(outputDir, "2026-07-22", broken.id))).toBe(false);
  });

  it("handles a 50+ employee batch with one forced failure without aborting", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 60; i++) {
      const employee = await repo.create({
        fullName: i === 30 ? "Broken Employee" : `Employee ${i}`,
        birthdate: "1990-01-01",
        timezone: "UTC",
      });
      ids.push(employee.id);
    }

    const renderer = new PosterRenderer(repo, new FakeRasterizer("Broken Employee"), outputDir);
    const report = await renderer.renderForDate("2026-07-22", ids);

    expect(report.succeeded.length).toBe(59);
    expect(report.failed.length).toBe(1);
  });

  it("writes a per-date manifest retrievable by date, listing every employee's outcome", async () => {
    const good = await repo.create({ fullName: "Ada Lovelace", birthdate: "1990-01-01", timezone: "UTC" });
    const broken = await repo.create({ fullName: "Broken Employee", birthdate: "1990-01-01", timezone: "UTC" });

    const renderer = new PosterRenderer(repo, new FakeRasterizer("Broken Employee"), outputDir);
    await renderer.renderForDate("2026-07-22", [good.id, broken.id]);

    const manifestRaw = readFileSync(manifestPath(outputDir, "2026-07-22"), "utf-8");
    const manifest = JSON.parse(manifestRaw);
    expect(manifest.date).toBe("2026-07-22");
    expect(manifest.succeeded).toHaveLength(1);
    expect(manifest.failed).toHaveLength(1);
  });

  it("rejects a path-traversal employee id instead of writing outside the output directory", async () => {
    const renderer = new PosterRenderer(repo, new FakeRasterizer(), outputDir);
    const maliciousId = "../../../evil-escaped";

    const result = await renderer.renderForEmployee(maliciousId, "2026-07-22");

    expect(result.status).toBe("failed");
    expect(existsSync(join(outputDir, "..", "..", "..", "evil-escaped.png"))).toBe(false);
    expect(existsSync(join(outputDir, "..", "..", "..", "evil-escaped.json"))).toBe(false);
  });

  it("rejects a path-traversal date instead of writing outside the output directory", async () => {
    const employee = await repo.create({ fullName: "Ada Lovelace", birthdate: "1990-01-01", timezone: "UTC" });
    const renderer = new PosterRenderer(repo, new FakeRasterizer(), outputDir);
    const maliciousDate = "../../../evil-date";

    const result = await renderer.renderForEmployee(employee.id, maliciousDate);

    expect(result.status).toBe("failed");
    expect(existsSync(join(outputDir, "..", "..", "..", "evil-date"))).toBe(false);
  });

  it("stores posters under a dated directory keyed by employee id", async () => {
    const employee = await repo.create({ fullName: "Alan Turing", birthdate: "1990-01-01", timezone: "UTC" });
    const renderer = new PosterRenderer(repo, new FakeRasterizer(), outputDir);
    const result = await renderer.renderForEmployee(employee.id, "2026-03-14");

    expect(result.filePath).toBe(join(outputDir, "2026-03-14", `${employee.id}.png`));
  });

  describe("pre-made poster templates", () => {
    let posterTemplates: InMemoryPosterTemplateRepository;
    let templateImagePath: string;

    beforeEach(() => {
      posterTemplates = new InMemoryPosterTemplateRepository();
      templateImagePath = join(outputDir, "template-source.png");
      writeFileSync(templateImagePath, Buffer.from("pre-made-poster-bytes"));
    });

    it("uses the library default template instead of auto-generating when one exists", async () => {
      await posterTemplates.create({ name: "Default poster", imagePath: templateImagePath });
      const employee = await repo.create({ fullName: "Ada Lovelace", birthdate: "1990-01-01", timezone: "UTC" });

      const renderer = new PosterRenderer(repo, new FakeRasterizer(), outputDir, posterTemplates);
      const result = await renderer.renderForEmployee(employee.id, "2026-07-22");

      expect(result.status).toBe("success");
      expect(readFileSync(result.filePath!)).toEqual(Buffer.from("pre-made-poster-bytes"));
    });

    it("prefers an employee's own poster override over the library default", async () => {
      await posterTemplates.create({ name: "Default poster", imagePath: join(outputDir, "default.png") });
      writeFileSync(join(outputDir, "default.png"), Buffer.from("default-bytes"));
      const override = await posterTemplates.create({ name: "Special poster", imagePath: templateImagePath });

      const employee = await repo.create({
        fullName: "Ada Lovelace",
        birthdate: "1990-01-01",
        timezone: "UTC",
        posterTemplateId: override.id,
      });

      const renderer = new PosterRenderer(repo, new FakeRasterizer(), outputDir, posterTemplates);
      const result = await renderer.renderForEmployee(employee.id, "2026-07-22");

      expect(readFileSync(result.filePath!)).toEqual(Buffer.from("pre-made-poster-bytes"));
    });

    it("falls back to auto-generating when a poster template repository is provided but empty", async () => {
      const employee = await repo.create({ fullName: "Ada Lovelace", birthdate: "1990-01-01", timezone: "UTC" });

      const renderer = new PosterRenderer(repo, new FakeRasterizer(), outputDir, posterTemplates);
      const result = await renderer.renderForEmployee(employee.id, "2026-07-22");

      expect(readFileSync(result.filePath!)).toEqual(Buffer.from("fake-png-bytes"));
    });
  });
});
