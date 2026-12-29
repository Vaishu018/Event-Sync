import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";
import { listDistinctTimezones } from "../birthdayDetection.js";
import { PlaywrightRasterizer } from "../htmlRasterizer.js";
import { ConsoleAlertChannel } from "../monitoring/alerts.js";
import { ConsoleNotificationChannel } from "../notifications.js";
import { PosterRenderer } from "../posterRenderer.js";
import { PrismaEmployeeRepository } from "../prismaRepository.js";
import { PrismaPosterTemplateRepository } from "../prismaPosterTemplateRepository.js";
import { PrismaRunRecordRepository } from "../prismaRunRecordRepository.js";
import { runDailyJob, SchedulerDeps } from "../scheduler.js";

const DEFAULT_RENDER_CONCURRENCY = 5;

export interface RerunArgs {
  date: string;
  timezones: string[] | "all";
}

/**
 * Parses `--date YYYY-MM-DD --timezone <tz>[,<tz>...]` or `--date YYYY-MM-DD --all-timezones`.
 * Exported for unit testing without needing a live database.
 */
export function parseArgs(argv: string[]): RerunArgs {
  const args = new Map<string, string>();
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--all-timezones") {
      args.set("all-timezones", "true");
      continue;
    }
    if (token?.startsWith("--")) {
      const key = token.slice(2);
      const value = argv[i + 1];
      if (value === undefined) {
        throw new Error(`Missing value for --${key}`);
      }
      args.set(key, value);
      i++;
    }
  }

  const date = args.get("date");
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error("Usage: rerun --date YYYY-MM-DD (--timezone <tz>[,<tz>...] | --all-timezones)");
  }

  if (args.get("all-timezones") === "true") {
    return { date, timezones: "all" };
  }
  const timezoneArg = args.get("timezone");
  if (!timezoneArg) {
    throw new Error("Usage: rerun --date YYYY-MM-DD (--timezone <tz>[,<tz>...] | --all-timezones)");
  }
  return { date, timezones: timezoneArg.split(",").map((tz) => tz.trim()) };
}

async function main() {
  const { date, timezones: requestedTimezones } = parseArgs(process.argv.slice(2));

  const prisma = new PrismaClient();
  const repo = new PrismaEmployeeRepository(prisma);
  const runRecords = new PrismaRunRecordRepository(prisma);
  const rasterizer = new PlaywrightRasterizer();
  const posterTemplates = new PrismaPosterTemplateRepository(prisma);
  const renderer = new PosterRenderer(repo, rasterizer, undefined, posterTemplates);
  const renderConcurrency = process.env.RENDER_CONCURRENCY ? Number(process.env.RENDER_CONCURRENCY) : DEFAULT_RENDER_CONCURRENCY;
  const deps: SchedulerDeps = {
    repo,
    renderer,
    runRecords,
    notifier: new ConsoleNotificationChannel(),
    alerts: new ConsoleAlertChannel(),
    renderConcurrency,
  };

  try {
    const timezones = requestedTimezones === "all" ? await listDistinctTimezones(repo) : requestedTimezones;
    if (timezones.length === 0) {
      console.warn("No timezone groups to re-run.");
      return;
    }
    for (const timezone of timezones) {
      const record = await runDailyJob(deps, timezone, date);
      console.log(
        `[${timezone}] date=${date} matched=${record.employeeIds.length} succeeded=${record.succeeded.length} failed=${record.failed.length}`
      );
      for (const failure of record.failed) {
        console.log(`  FAILED ${failure.employeeId}: ${failure.error}`);
      }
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
