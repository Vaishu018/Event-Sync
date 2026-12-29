import type { Server } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/api/server.js";
import { DigestService } from "../src/digestService.js";
import { HtmlRasterizer, RasterizeOptions } from "../src/htmlRasterizer.js";
import { InMemoryEmployeeRepository } from "../src/inMemoryRepository.js";
import { InMemoryPosterApprovalRepository } from "../src/inMemoryPosterApprovalRepository.js";
import { InMemoryRunRecordRepository } from "../src/inMemoryRunRecordRepository.js";
import { PosterRenderer } from "../src/posterRenderer.js";

class FakeRasterizer implements HtmlRasterizer {
  async renderPng(_html: string, _options: RasterizeOptions): Promise<Buffer> {
    return Buffer.from("fake-png-bytes");
  }
  async dispose(): Promise<void> {}
}

describe("Digest API", () => {
  let server: Server;
  let baseUrl: string;
  let employeeRepo: InMemoryEmployeeRepository;
  let runRecords: InMemoryRunRecordRepository;
  let renderer: PosterRenderer;
  let outputDir: string;
  let publicDir: string;

  beforeEach(async () => {
    employeeRepo = new InMemoryEmployeeRepository();
    runRecords = new InMemoryRunRecordRepository();
    const approvals = new InMemoryPosterApprovalRepository();
    outputDir = mkdtempSync(join(tmpdir(), "birthdayos-api-posters-"));
    publicDir = mkdtempSync(join(tmpdir(), "birthdayos-api-public-"));
    writeFileSync(join(publicDir, "digest.html"), "<html><body>BirthdayOS digest</body></html>", "utf-8");

    renderer = new PosterRenderer(employeeRepo, new FakeRasterizer(), outputDir);
    const digestService = new DigestService(runRecords, approvals, employeeRepo, renderer);
    const app = createApp(digestService, { postersDir: outputDir, publicDir });

    await new Promise<void>((resolve) => {
      server = app.listen(0, resolve);
    });
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    rmSync(outputDir, { recursive: true, force: true });
    rmSync(publicDir, { recursive: true, force: true });
  });

  async function seedEmployeeWithPoster(date: string) {
    const employee = await employeeRepo.create({ fullName: "Ada Lovelace", birthdate: "1990-07-22", timezone: "UTC" });
    const report = await renderer.renderForDate(date, [employee.id]);
    await runRecords.create({ date, timezone: "UTC", employeeIds: [employee.id], succeeded: report.succeeded, failed: report.failed });
    return employee;
  }

  it("serves the static digest UI at /", async () => {
    const res = await fetch(`${baseUrl}/`);
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain("BirthdayOS digest");
  });

  it("GET /digest/:date returns 400 for a malformed date", async () => {
    const res = await fetch(`${baseUrl}/digest/not-a-date`);
    expect(res.status).toBe(400);
  });

  it("GET /digest/:date returns the generated posters for that date", async () => {
    const employee = await seedEmployeeWithPoster("2026-07-22");

    const res = await fetch(`${baseUrl}/digest/2026-07-22`);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.entries).toHaveLength(1);
    expect(body.entries[0]).toMatchObject({ employeeId: employee.id, status: "pending" });
  });

  it("GET /digest/:date returns an empty list for a date with no runs", async () => {
    const res = await fetch(`${baseUrl}/digest/2026-01-01`);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.entries).toEqual([]);
  });

  it("POST .../approve requires an actor in the body", async () => {
    const employee = await seedEmployeeWithPoster("2026-07-22");
    const res = await fetch(`${baseUrl}/digest/2026-07-22/${employee.id}/approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
  });

  it("POST .../approve transitions status and is reflected on the next digest fetch", async () => {
    const employee = await seedEmployeeWithPoster("2026-07-22");

    const approveRes = await fetch(`${baseUrl}/digest/2026-07-22/${employee.id}/approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actor: "hr-admin@example.com" }),
    });
    expect(approveRes.status).toBe(200);
    const approveBody = await approveRes.json();
    expect(approveBody.status).toBe("approved");

    const digestRes = await fetch(`${baseUrl}/digest/2026-07-22`);
    const digestBody = await digestRes.json();
    expect(digestBody.entries[0].status).toBe("approved");
  });

  it("POST .../skip returns 404 for an employee with no rendered poster that day", async () => {
    const res = await fetch(`${baseUrl}/digest/2026-07-22/nonexistent-id/skip`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actor: "hr-admin@example.com" }),
    });
    expect(res.status).toBe(404);
  });

  it("POST .../regenerate re-renders and resets status to pending", async () => {
    const employee = await seedEmployeeWithPoster("2026-07-22");
    await fetch(`${baseUrl}/digest/2026-07-22/${employee.id}/approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actor: "hr-admin@example.com" }),
    });

    const res = await fetch(`${baseUrl}/digest/2026-07-22/${employee.id}/regenerate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actor: "hr-admin@example.com" }),
    });
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.status).toBe("pending");
  });

  it("serves rendered poster images under /posters/:date/:employeeId.png", async () => {
    const employee = await seedEmployeeWithPoster("2026-07-22");

    const res = await fetch(`${baseUrl}/posters/2026-07-22/${employee.id}.png`);

    expect(res.status).toBe(200);
    const buf = Buffer.from(await res.arrayBuffer());
    expect(buf.toString()).toBe("fake-png-bytes");
  });
});
