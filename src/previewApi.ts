import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./api/server.js";
import { DigestService } from "./digestService.js";
import { PlaywrightRasterizer } from "./htmlRasterizer.js";
import { InMemoryEmployeeRepository } from "./inMemoryRepository.js";
import { InMemoryPosterApprovalRepository } from "./inMemoryPosterApprovalRepository.js";
import { InMemoryRunRecordRepository } from "./inMemoryRunRecordRepository.js";
import { PosterRenderer } from "./posterRenderer.js";
import { runDailyJob } from "./scheduler.js";

/**
 * Starts the real Express digest API against real rendered posters (actual
 * Chromium output, not a fake rasterizer) so the full stack — render ->
 * run record -> digest -> approve/skip/regenerate -> static file serving —
 * can be exercised with real HTTP requests. Run with `npm run preview:api`.
 */
const __dirname = dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = join(__dirname, "..", "posters");
const PUBLIC_DIR = join(__dirname, "..", "public");
const PORT = 3000;
const DATE = "2026-07-22";

async function main() {
  const repo = new InMemoryEmployeeRepository();
  const runRecords = new InMemoryRunRecordRepository();
  const approvals = new InMemoryPosterApprovalRepository();
  const rasterizer = new PlaywrightRasterizer();
  const renderer = new PosterRenderer(repo, rasterizer, OUTPUT_DIR);
  const digestService = new DigestService(runRecords, approvals, repo, renderer);

  await repo.create({ fullName: "Ada Lovelace", birthdate: "1990-07-22", timezone: "UTC", department: "Engineering" });
  await repo.create({ fullName: "Grace Hopper", birthdate: "1990-07-22", timezone: "UTC" });

  const record = await runDailyJob({ repo, renderer, runRecords }, "UTC", DATE);
  console.log(`Rendered ${record.succeeded.length} poster(s) for ${DATE}\n`);

  const app = createApp(digestService, { postersDir: OUTPUT_DIR, publicDir: PUBLIC_DIR });
  const server = app.listen(PORT, async () => {
    const baseUrl = `http://localhost:${PORT}`;
    console.log(`Digest API listening on ${baseUrl}`);

    const digestRes = await fetch(`${baseUrl}/digest/${DATE}`);
    const digest = (await digestRes.json()) as { entries: Array<{ employeeId: string }> };
    console.log(`GET /digest/${DATE} -> ${digestRes.status}, ${digest.entries.length} entries`);

    const firstEmployeeId = digest.entries[0]!.employeeId;
    const approveRes = await fetch(`${baseUrl}/digest/${DATE}/${firstEmployeeId}/approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ actor: "preview-script" }),
    });
    const approved = (await approveRes.json()) as { status: string };
    console.log(`POST .../approve -> ${approveRes.status}, status=${approved.status}`);

    const imageRes = await fetch(`${baseUrl}/posters/${DATE}/${firstEmployeeId}.png`);
    console.log(`GET /posters/${DATE}/${firstEmployeeId}.png -> ${imageRes.status}, content-type=${imageRes.headers.get("content-type")}`);

    const uiRes = await fetch(`${baseUrl}/`);
    const uiBody = await uiRes.text();
    console.log(`GET / -> ${uiRes.status}, ${uiBody.includes("Daily Digest") ? "digest UI markup present" : "UNEXPECTED: markup missing"}`);

    server.close();
    await rasterizer.dispose();
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
