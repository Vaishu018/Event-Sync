import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { InMemoryEmployeeRepository } from "./inMemoryRepository.js";
import { PlaywrightRasterizer } from "./htmlRasterizer.js";
import { PosterRenderer } from "./posterRenderer.js";

/**
 * Renders sample employees through the real Playwright pipeline into
 * ./posters/{date}/, including one deliberately-broken employee id to
 * demonstrate batch isolation. Run with `npm run preview:render`.
 */
const __dirname = dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = join(__dirname, "..", "posters");
const DATE = "2026-07-22";

async function main() {
  const repo = new InMemoryEmployeeRepository();
  const rasterizer = new PlaywrightRasterizer();
  const renderer = new PosterRenderer(repo, rasterizer, OUTPUT_DIR);

  const ada = await repo.create({
    fullName: "Ada Lovelace",
    birthdate: "1990-01-01",
    timezone: "UTC",
    department: "Engineering",
    photoUrl: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&h=400&fit=crop",
  });
  const grace = await repo.create({
    fullName: "Grace Hopper",
    birthdate: "1990-01-01",
    timezone: "UTC",
    department: "US Navy / Research",
  });
  const katherine = await repo.create({
    fullName: "Katherine Johnson",
    birthdate: "1990-01-01",
    timezone: "UTC",
  });

  const report = await renderer.renderForDate(DATE, [ada.id, grace.id, katherine.id, "nonexistent-employee-id"]);

  console.log(`Rendered ${report.succeeded.length} succeeded, ${report.failed.length} failed`);
  console.log(`Output: ${join(OUTPUT_DIR, DATE)}`);
  for (const r of report.failed) {
    console.log(`  FAILED ${r.employeeId}: ${r.error}`);
  }

  await rasterizer.dispose();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
