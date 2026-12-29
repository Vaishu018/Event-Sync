import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";
import { buildChannelsFromEnv } from "../delivery/buildChannelsFromEnv.js";
import { DeliveryService } from "../delivery/deliveryService.js";
import { PrismaDeliveryRepository } from "../delivery/prismaDeliveryRepository.js";
import { PosterDeliveryPayload } from "../delivery/deliveryChannel.js";
import { DigestService } from "../digestService.js";
import { PlaywrightRasterizer } from "../htmlRasterizer.js";
import { ConsoleAlertChannel, buildAlert } from "../monitoring/alerts.js";
import { PosterRenderer } from "../posterRenderer.js";
import { PrismaEmployeeRepository } from "../prismaRepository.js";
import { PrismaPosterApprovalRepository } from "../prismaPosterApprovalRepository.js";
import { PrismaPosterTemplateRepository } from "../prismaPosterTemplateRepository.js";
import { PrismaRunRecordRepository } from "../prismaRunRecordRepository.js";
import { isValidCalendarDate } from "../validation.js";

const DEFAULT_DELIVERY_CONCURRENCY = 3;
const USAGE = "Usage: deliver --date DD/MM/YYYY (e.g. --date 01/01/2000)";
const DDMMYYYY_PATTERN = /^(\d{2})\/(\d{2})\/(\d{4})$/;

/**
 * Accepts the CLI-facing date as DD/MM/YYYY and converts it to the
 * YYYY-MM-DD form every internal date (DailyRunRecord, PosterApproval,
 * DeliveryRecord, poster file paths, digestService) already uses — the
 * DD/MM/YYYY format is purely a CLI ergonomics choice, not a storage change.
 */
export function parseArgs(argv: string[]): { date: string } {
  const dateIndex = argv.indexOf("--date");
  const rawDate = dateIndex >= 0 ? argv[dateIndex + 1] : undefined;
  if (!rawDate) {
    throw new Error(USAGE);
  }

  const match = DDMMYYYY_PATTERN.exec(rawDate);
  if (!match) {
    throw new Error(`Invalid date "${rawDate}": expected DD/MM/YYYY. ${USAGE}`);
  }

  const [, day, month, year] = match;
  const isoDate = `${year}-${month}-${day}`;
  if (!isValidCalendarDate(isoDate)) {
    throw new Error(`Invalid date "${rawDate}": ${day}/${month}/${year} is not a real calendar date.`);
  }

  return { date: isoDate };
}

async function main() {
  const { date } = parseArgs(process.argv.slice(2));

  const prisma = new PrismaClient();
  const repo = new PrismaEmployeeRepository(prisma);
  const runRecords = new PrismaRunRecordRepository(prisma);
  const approvals = new PrismaPosterApprovalRepository(prisma);
  const deliveries = new PrismaDeliveryRepository(prisma);
  const rasterizer = new PlaywrightRasterizer();
  const posterTemplates = new PrismaPosterTemplateRepository(prisma);
  const renderer = new PosterRenderer(repo, rasterizer, undefined, posterTemplates);
  const digestService = new DigestService(runRecords, approvals, repo, renderer, deliveries);

  const alerts = new ConsoleAlertChannel();

  try {
    const channels = buildChannelsFromEnv();
    const deliveryService = new DeliveryService(channels, deliveries);

    const approved = await digestService.listApprovedForDate(date);
    if (approved.length === 0) {
      console.log(`No approved posters for ${date}.`);
      return;
    }

    const posters: PosterDeliveryPayload[] = [];
    for (const approval of approved) {
      const employee = await repo.findById(approval.employeeId);
      posters.push({
        date,
        employeeId: approval.employeeId,
        employeeName: employee?.fullName ?? "(unknown employee)",
        department: employee?.department ?? null,
        posterPath: approval.posterPath,
      });
    }

    const concurrency = process.env.DELIVERY_CONCURRENCY ? Number(process.env.DELIVERY_CONCURRENCY) : DEFAULT_DELIVERY_CONCURRENCY;
    const records = await deliveryService.deliverApprovedForDate(posters, { concurrency });
    for (const record of records) {
      console.log(`[${record.channel}] employee=${record.employeeId} status=${record.status} attempts=${record.attempts}${record.error ? ` error=${record.error}` : ""}`);
    }

    const failed = records.filter((r) => r.status === "failed");
    if (failed.length > 0) {
      const summary = failed.map((r) => `${r.channel}/${r.employeeId}`).slice(0, 5).join(", ");
      await alerts.send(
        buildAlert("delivery", "warning", `${failed.length} of ${records.length} delivery attempt(s) failed for ${date}: ${summary}${failed.length > 5 ? ", ..." : ""}`)
      );
    }
  } finally {
    await rasterizer.dispose();
    await prisma.$disconnect();
  }
}

const isMainModule = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMainModule) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
