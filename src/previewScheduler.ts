import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { listDistinctTimezones, localDateString } from "./birthdayDetection.js";
import { PlaywrightRasterizer } from "./htmlRasterizer.js";
import { InMemoryEmployeeRepository } from "./inMemoryRepository.js";
import { InMemoryRunRecordRepository } from "./inMemoryRunRecordRepository.js";
import { PosterRenderer } from "./posterRenderer.js";
import { runDailyJob } from "./scheduler.js";

/**
 * End-to-end demo of Session 4 wired to the real Session 3 rendering
 * pipeline: creates employees across two timezones (one with a Feb 29
 * birthday, one opted out), runs the daily job "now" for each timezone
 * group, and prints the resulting DailyRunRecords. Run with
 * `npm run preview:scheduler`.
 */
const __dirname = dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = join(__dirname, "..", "posters");

async function main() {
  const repo = new InMemoryEmployeeRepository();
  const runRecords = new InMemoryRunRecordRepository();
  const rasterizer = new PlaywrightRasterizer();
  const renderer = new PosterRenderer(repo, rasterizer, OUTPUT_DIR);

  const today = new Date();
  const monthDay = (timezone: string) => localDateString(today, timezone).slice(5); // "MM-DD"

  await repo.create({
    fullName: "Ada Lovelace",
    birthdate: `1990-${monthDay("America/New_York")}`,
    timezone: "America/New_York",
    department: "Engineering",
  });
  await repo.create({ fullName: "Not Today", birthdate: "1990-01-05", timezone: "America/New_York" });
  const optedOut = await repo.create({
    fullName: "Opted Out Person",
    birthdate: `1990-${monthDay("America/New_York")}`,
    timezone: "America/New_York",
  });
  await repo.setOptOut(optedOut.id, true);
  await repo.create({
    fullName: "Tokyo Person",
    birthdate: `1990-${monthDay("Asia/Tokyo")}`,
    timezone: "Asia/Tokyo",
  });

  const timezones = await listDistinctTimezones(repo);
  console.log(`Timezone groups: ${timezones.join(", ")}\n`);

  for (const timezone of timezones) {
    const date = localDateString(today, timezone);
    const record = await runDailyJob({ repo, renderer, runRecords }, timezone, date);
    console.log(`[${timezone}] date=${record.date}`);
    console.log(`  matched: ${record.employeeIds.length} (excludes opted-out automatically)`);
    console.log(`  succeeded: ${record.succeeded.map((r) => r.employeeId).join(", ") || "(none)"}`);
    console.log(`  failed: ${record.failed.length}`);
  }

  console.log(`\nRendered posters under: ${OUTPUT_DIR}`);

  await rasterizer.dispose();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
