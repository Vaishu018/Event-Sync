import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";
import { createSmtpEmailTransport } from "../delivery/nodemailerEmailTransport.js";
import { PlaywrightRasterizer } from "../htmlRasterizer.js";
import { PosterRenderer } from "../posterRenderer.js";
import { PrismaEmployeeRepository } from "../prismaRepository.js";
import { PrismaPosterTemplateRepository } from "../prismaPosterTemplateRepository.js";
import { ReminderPosterRenderer, ReminderService } from "../reminderService.js";

const NO_POSTER_RENDERER: ReminderPosterRenderer = {
  renderForEmployee() {
    throw new Error("Poster rendering isn't available for the weekly digest.");
  },
};

export function parseArgs(argv: string[]): { mode: "weekly" | "daily" } {
  if (argv.includes("--weekly")) return { mode: "weekly" };
  if (argv.includes("--daily")) return { mode: "daily" };
  throw new Error("Usage: sendReminders --weekly | --daily");
}

async function main() {
  const { mode } = parseArgs(process.argv.slice(2));

  if (!process.env.EMAIL_SMTP_URL || !process.env.EMAIL_TO || !process.env.EMAIL_FROM) {
    throw new Error("EMAIL_SMTP_URL, EMAIL_TO, and EMAIL_FROM must all be set to send reminders.");
  }

  const prisma = new PrismaClient();
  const repo = new PrismaEmployeeRepository(prisma);

  // Only the daily (one-day-before) reminder attaches a rendered poster, so
  // the weekly digest never needs a browser spun up for it.
  const rasterizer = mode === "daily" ? new PlaywrightRasterizer() : null;
  const posterRenderer: ReminderPosterRenderer = rasterizer
    ? new PosterRenderer(repo, rasterizer, undefined, new PrismaPosterTemplateRepository(prisma))
    : NO_POSTER_RENDERER;

  const service = new ReminderService(
    createSmtpEmailTransport(process.env.EMAIL_SMTP_URL),
    { to: process.env.EMAIL_TO, from: process.env.EMAIL_FROM },
    posterRenderer
  );

  try {
    if (mode === "weekly") {
      await service.sendWeeklyDigest(repo);
      console.log(`Weekly birthday digest sent to ${process.env.EMAIL_TO}.`);
    } else {
      const { sent, failed } = await service.sendOneDayReminders(repo);
      console.log(`One-day-before reminders: ${sent} sent, ${failed} failed.`);
    }
  } finally {
    await rasterizer?.dispose();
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
