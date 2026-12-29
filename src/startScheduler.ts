import { PrismaClient } from "@prisma/client";
import { listDistinctTimezones } from "./birthdayDetection.js";
import { buildChannelsFromEnv } from "./delivery/buildChannelsFromEnv.js";
import { DeliveryService } from "./delivery/deliveryService.js";
import { createSmtpEmailTransport } from "./delivery/nodemailerEmailTransport.js";
import { EmailMessage, EmailTransport } from "./delivery/emailTransport.js";
import { PrismaDeliveryRepository } from "./delivery/prismaDeliveryRepository.js";
import { PrismaEventMessageTemplateRepository } from "./prismaEventMessageTemplateRepository.js";
import { PrismaEventPreparationTaskRepository } from "./prismaEventPreparationTaskRepository.js";
import { scheduleEventReminderJob } from "./eventReminderScheduler.js";
import { schedulePreparationTaskReminderJob } from "./preparationTaskReminderScheduler.js";
import { PlaywrightRasterizer } from "./htmlRasterizer.js";
import { ConsoleAlertChannel } from "./monitoring/alerts.js";
import { ConsoleNotificationChannel } from "./notifications.js";
import { PosterRenderer } from "./posterRenderer.js";
import { PrismaEmployeeRepository } from "./prismaRepository.js";
import { PrismaEventRepository } from "./prismaEventRepository.js";
import { PrismaInAppNotificationRepository } from "./prismaInAppNotificationRepository.js";
import { PrismaPosterApprovalRepository } from "./prismaPosterApprovalRepository.js";
import { PrismaPosterTemplateRepository } from "./prismaPosterTemplateRepository.js";
import { PrismaRunRecordRepository } from "./prismaRunRecordRepository.js";
import { ReminderService } from "./reminderService.js";
import { scheduleReminderJobs } from "./reminderScheduler.js";
import { AutoDeliverConfig, scheduleDailyJobs, scheduleMissedRunWatchdog } from "./scheduler.js";

const DEFAULT_RENDER_CONCURRENCY = 5;
const DEFAULT_DELIVERY_CONCURRENCY = 3;

/** Used when EMAIL_SMTP_URL isn't set, so the event reminder job can still run for "in_app" reminders -- an email-channel reminder fails cleanly (and retries/terminally fails per the normal policy) instead of the whole job refusing to start. */
class UnconfiguredEmailTransport implements EmailTransport {
  async sendMail(_message: EmailMessage): Promise<void> {
    throw new Error("Email is not configured on this server (EMAIL_SMTP_URL/EMAIL_FROM missing)");
  }
}

/**
 * Production entrypoint: discovers every timezone group currently in use and
 * schedules a daily 9AM-local cron job for each, plus an hourly watchdog that
 * alerts if a timezone group's expected run never happened. Run with
 * `npm run scheduler` as a long-lived process (it never exits on its own).
 *
 * Every poster is auto-approved and delivered the same day it's generated —
 * no HR approval click in between, so at least one delivery channel must be
 * configured in the environment for anything to actually go out.
 *
 * Note: timezone groups are discovered once at startup. Adding an employee
 * in a brand-new timezone requires restarting this process (or a redeploy)
 * before that timezone gets its own cron job — see docs/RUNBOOK.md.
 */
async function main() {
  const prisma = new PrismaClient();
  const repo = new PrismaEmployeeRepository(prisma);
  const runRecords = new PrismaRunRecordRepository(prisma);
  const rasterizer = new PlaywrightRasterizer();
  const posterTemplates = new PrismaPosterTemplateRepository(prisma);
  const renderer = new PosterRenderer(repo, rasterizer, undefined, posterTemplates);

  const timezones = await listDistinctTimezones(repo);
  if (timezones.length === 0) {
    console.warn("No employees found; no timezone groups to schedule.");
  }

  const notifier = new ConsoleNotificationChannel();
  const alerts = new ConsoleAlertChannel();
  const renderConcurrency = process.env.RENDER_CONCURRENCY ? Number(process.env.RENDER_CONCURRENCY) : DEFAULT_RENDER_CONCURRENCY;

  const channels = buildChannelsFromEnv();
  let autoDeliver: AutoDeliverConfig | undefined;
  if (channels.length > 0) {
    const approvals = new PrismaPosterApprovalRepository(prisma);
    const deliveries = new PrismaDeliveryRepository(prisma);
    const deliveryConcurrency = process.env.DELIVERY_CONCURRENCY ? Number(process.env.DELIVERY_CONCURRENCY) : DEFAULT_DELIVERY_CONCURRENCY;
    autoDeliver = { approvals, deliveryService: new DeliveryService(channels, deliveries), deliveryConcurrency };
    console.log(`Auto-delivery enabled on ${channels.map((c) => c.name).join(", ")} — posters send the same day, no approval step.`);
  } else {
    console.warn("No delivery channel configured (Email/Slack/Teams/WhatsApp); posters will render but nothing will be auto-sent.");
  }

  const tasks = scheduleDailyJobs({ repo, renderer, runRecords, notifier, alerts, renderConcurrency, autoDeliver }, timezones);
  console.log(`Scheduled daily birthday job for ${tasks.length} timezone group(s): ${timezones.join(", ")}`);

  if (timezones.length > 0) {
    scheduleMissedRunWatchdog(runRecords, timezones, alerts);
    console.log("Missed-run watchdog scheduled (hourly).");
  }

  if (process.env.EMAIL_SMTP_URL && process.env.EMAIL_TO && process.env.EMAIL_FROM) {
    const reminderService = new ReminderService(
      createSmtpEmailTransport(process.env.EMAIL_SMTP_URL),
      { to: process.env.EMAIL_TO, from: process.env.EMAIL_FROM },
      renderer
    );
    // Only the weekly digest — the day-before poster reminder is off, since
    // posters now auto-send the same day they're generated.
    scheduleReminderJobs(reminderService, repo, alerts, { enableOneDayBefore: false });
    console.log(`HR weekly birthday digest scheduled to ${process.env.EMAIL_TO}.`);
  } else {
    console.warn("EMAIL_SMTP_URL/EMAIL_TO/EMAIL_FROM not fully set; the HR weekly digest is disabled.");
  }

  // Runs regardless of email config -- "in_app" reminders don't need SMTP at
  // all; an email-channel reminder without EMAIL_SMTP_URL configured simply
  // fails (and retries/terminally fails) through the normal retry policy.
  const eventEmailTransport =
    process.env.EMAIL_SMTP_URL && process.env.EMAIL_FROM ? createSmtpEmailTransport(process.env.EMAIL_SMTP_URL) : new UnconfiguredEmailTransport();
  scheduleEventReminderJob(
    new PrismaEventRepository(prisma),
    repo,
    eventEmailTransport,
    new PrismaInAppNotificationRepository(prisma),
    new PrismaEventMessageTemplateRepository(prisma),
    { from: process.env.EMAIL_FROM ?? "noreply@localhost" },
    alerts
  );
  console.log(
    process.env.EMAIL_SMTP_URL && process.env.EMAIL_FROM
      ? "Event reminder job scheduled (polls every minute; email + in-app channels both active)."
      : "Event reminder job scheduled (polls every minute; EMAIL_SMTP_URL/EMAIL_FROM not set, so only in-app reminders will actually deliver)."
  );

  // Preparation task deadline reminders -- a simpler, best-effort, email-only
  // job (see preparationTaskReminderProcessor.ts); does nothing useful
  // without EMAIL_SMTP_URL/EMAIL_FROM configured, so it's not worth starting without them.
  if (process.env.EMAIL_SMTP_URL && process.env.EMAIL_FROM) {
    schedulePreparationTaskReminderJob(
      new PrismaEventPreparationTaskRepository(prisma),
      new PrismaEventRepository(prisma),
      repo,
      createSmtpEmailTransport(process.env.EMAIL_SMTP_URL),
      { from: process.env.EMAIL_FROM },
      alerts
    );
    console.log("Preparation task deadline reminder job scheduled (polls every 5 minutes).");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
