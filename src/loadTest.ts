import { runWithConcurrency } from "./concurrency.js";
import { getEmployeesWithBirthdayToday } from "./birthdayDetection.js";
import { AlwaysSucceedsFakeChannel } from "./loadTestFakes.js";
import { DeliveryService } from "./delivery/deliveryService.js";
import { PosterDeliveryPayload } from "./delivery/deliveryChannel.js";
import { InMemoryDeliveryRepository } from "./delivery/inMemoryDeliveryRepository.js";
import { DigestService } from "./digestService.js";
import { HtmlRasterizer, RasterizeOptions } from "./htmlRasterizer.js";
import { InMemoryEmployeeRepository } from "./inMemoryRepository.js";
import { InMemoryPosterApprovalRepository } from "./inMemoryPosterApprovalRepository.js";
import { InMemoryRunRecordRepository } from "./inMemoryRunRecordRepository.js";
import { PosterRenderer } from "./posterRenderer.js";

/**
 * Load-tests the full daily pipeline (detection -> render -> digest ->
 * delivery) at PRD-target scale: a 5,000-employee org where a large
 * single-day birthday cluster (500 people, the PRD's specific volume risk)
 * all share today's birthday. Uses a fast fake rasterizer/HTTP client so the
 * *orchestration* (concurrency, isolation, data-structure scaling) can be
 * measured without waiting hours for real Chromium renders — see
 * htmlRasterizer.test.ts for the real-render timing baseline this
 * extrapolates from. A subset of the cluster is deliberately poisoned to
 * confirm per-employee isolation holds under load, per Session 7's brief.
 * Run with `npm run loadtest`.
 */
const TOTAL_EMPLOYEES = 5000;
const TARGET_DATE = "2026-07-22";
const CLUSTER_SIZE = 500;
const POISON_COUNT = 25; // ~5% of the cluster forced to fail render, and a few forced to fail delivery
const RENDER_CONCURRENCY = 20;
const DELIVERY_CONCURRENCY = 10;

class LoadTestRasterizer implements HtmlRasterizer {
  async renderPng(html: string, _options: RasterizeOptions): Promise<Buffer> {
    if (html.includes("POISON-RENDER")) {
      throw new Error("Simulated render failure (load test poison)");
    }
    return Buffer.from("fake-png-bytes");
  }
  async dispose(): Promise<void> {}
}

function randomOtherDate(avoidMonth: number, avoidDay: number): string {
  for (;;) {
    const month = 1 + Math.floor(Math.random() * 12);
    const day = 1 + Math.floor(Math.random() * 28);
    if (month === avoidMonth && day === avoidDay) continue;
    return `1990-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
}

async function main() {
  const repo = new InMemoryEmployeeRepository();
  const runRecords = new InMemoryRunRecordRepository();
  const approvals = new InMemoryPosterApprovalRepository();
  const deliveries = new InMemoryDeliveryRepository();

  const [, targetMonth, targetDay] = TARGET_DATE.split("-").map(Number);
  const clusterBirthdate = `1990-${String(targetMonth).padStart(2, "0")}-${String(targetDay).padStart(2, "0")}`;

  console.log(`Seeding ${TOTAL_EMPLOYEES} employees (${CLUSTER_SIZE} sharing today's birthday, ${POISON_COUNT} poisoned)...`);
  let seedStart = Date.now();
  for (let i = 0; i < TOTAL_EMPLOYEES; i++) {
    const isClusterMember = i < CLUSTER_SIZE;
    const isPoisoned = i < POISON_COUNT; // first N cluster members are poisoned
    await repo.create({
      fullName: isPoisoned ? `POISON-RENDER Employee ${i}` : `Employee ${i}`,
      birthdate: isClusterMember ? clusterBirthdate : randomOtherDate(targetMonth!, targetDay!),
      timezone: "UTC",
    });
  }
  console.log(`  seeded in ${Date.now() - seedStart}ms\n`);

  console.log("Stage 1: detection across the full 5,000-employee roster");
  let start = Date.now();
  const matched = await getEmployeesWithBirthdayToday(repo, "UTC", TARGET_DATE);
  console.log(`  matched ${matched.length} employees in ${Date.now() - start}ms\n`);

  console.log(`Stage 2: render (fake rasterizer, concurrency=${RENDER_CONCURRENCY})`);
  const outputDir = `${process.cwd()}/.loadtest-posters`;
  const renderer = new PosterRenderer(repo, new LoadTestRasterizer(), outputDir);
  start = Date.now();
  const report = await renderer.renderForDate(
    TARGET_DATE,
    matched.map((e) => e.id),
    { concurrency: RENDER_CONCURRENCY }
  );
  const renderMs = Date.now() - start;
  console.log(`  succeeded=${report.succeeded.length} failed=${report.failed.length} in ${renderMs}ms`);
  console.log(`  isolation check: expected ${POISON_COUNT} failures -> got ${report.failed.length} (${report.failed.length === POISON_COUNT ? "PASS" : "MISMATCH"})\n`);

  await runRecords.create({
    date: TARGET_DATE,
    timezone: "UTC",
    employeeIds: matched.map((e) => e.id),
    succeeded: report.succeeded,
    failed: report.failed,
  });

  console.log("Stage 3: digest (build + bulk-approve every succeeded poster)");
  const digestService = new DigestService(runRecords, approvals, repo, renderer, deliveries);
  start = Date.now();
  const entries = await digestService.getDigestForDate(TARGET_DATE);
  const digestBuildMs = Date.now() - start;

  start = Date.now();
  const approvable = entries.filter((e) => e.status === "pending");
  await runWithConcurrency(approvable, (entry) => digestService.approve(TARGET_DATE, entry.employeeId, "load-test"), { concurrency: 20 });
  const approveMs = Date.now() - start;
  console.log(`  built ${entries.length}-entry digest in ${digestBuildMs}ms, bulk-approved ${approvable.length} in ${approveMs}ms\n`);

  console.log(`Stage 4: delivery (fake channels, concurrency=${DELIVERY_CONCURRENCY}, one channel forced to fail for a subset)`);
  const flakyChannel = new AlwaysSucceedsFakeChannel("slack", 10); // fails the first 10 deliveries it sees
  const reliableChannel = new AlwaysSucceedsFakeChannel("email");
  const deliveryService = new DeliveryService([flakyChannel, reliableChannel], deliveries, { maxAttempts: 1, baseDelayMs: 0 });

  const approvedForDelivery = await digestService.listApprovedForDate(TARGET_DATE);
  const posters: PosterDeliveryPayload[] = approvedForDelivery.map((a) => ({
    date: TARGET_DATE,
    employeeId: a.employeeId,
    employeeName: "Employee",
    department: null,
    posterPath: a.posterPath,
  }));

  start = Date.now();
  const deliveryRecords = await deliveryService.deliverApprovedForDate(posters, { concurrency: DELIVERY_CONCURRENCY });
  const deliveryMs = Date.now() - start;
  const deliveryFailures = deliveryRecords.filter((r) => r.status === "failed");
  console.log(`  ${deliveryRecords.length} delivery attempts (${posters.length} posters x 2 channels) in ${deliveryMs}ms`);
  console.log(`  ${deliveryFailures.length} failed (expected ~10 from the flaky channel), ${deliveryRecords.length - deliveryFailures.length} sent\n`);

  console.log("=== Summary ===");
  console.log(`Total employees:      ${TOTAL_EMPLOYEES}`);
  console.log(`Cluster matched:      ${matched.length}`);
  console.log(`Render:               ${renderMs}ms (${(renderMs / matched.length).toFixed(1)}ms/employee, fake rasterizer)`);
  console.log(`Digest build+approve: ${digestBuildMs + approveMs}ms`);
  console.log(`Delivery:             ${deliveryMs}ms`);
  console.log(`Total pipeline time:  ${renderMs + digestBuildMs + approveMs + deliveryMs}ms`);
  const measuredSerialMsPerPoster = 0.4; // measured: 20 real Chromium renders, concurrency=1 -> ~8.0s (401ms/poster)
  const measuredSpeedup = 1.7; // measured: same 20 renders at concurrency=20 -> ~4.7s total, NOT ~20x
  const realSerialEstimateS = CLUSTER_SIZE * measuredSerialMsPerPoster;
  const realConcurrentEstimateS = realSerialEstimateS / measuredSpeedup;
  console.log(`\nReal-Chromium measurement (separate one-off check, 20 posters through PlaywrightRasterizer):`);
  console.log(`  concurrency=1:  ~401ms/poster serial`);
  console.log(`  concurrency=20: only a 1.7x speedup, NOT ~20x -- a single shared browser instance doesn't`);
  console.log(`  parallelize rendering linearly (likely single-process rendering-pipeline contention, not CPU count).`);
  console.log(`  Extrapolated for a ${CLUSTER_SIZE}-person cluster: ~${realSerialEstimateS.toFixed(0)}s serial, ~${realConcurrentEstimateS.toFixed(0)}s at concurrency=${RENDER_CONCURRENCY}.`);
  console.log(`  Recommendation: for clusters well beyond ~500, scale with multiple PlaywrightRasterizer`);
  console.log(`  *processes* (one per worker), not just more pages on one browser instance.`);

  const isolationPassed = report.failed.length === POISON_COUNT && deliveryFailures.length > 0 && deliveryRecords.length - deliveryFailures.length > 0;
  if (!isolationPassed) {
    console.error("\nISOLATION CHECK FAILED");
    process.exit(1);
  }
  console.log("\nIsolation held under load: poisoned renders and a flaky channel did not block the rest of the batch.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
