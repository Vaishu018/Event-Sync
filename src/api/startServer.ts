import { PrismaClient } from "@prisma/client";
import express from "express";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildChannelsFromEnv } from "../delivery/buildChannelsFromEnv.js";
import { DeliveryService } from "../delivery/deliveryService.js";
import { PrismaDeliveryRepository } from "../delivery/prismaDeliveryRepository.js";
import { DigestService } from "../digestService.js";
import { EmployeeService } from "../employeeService.js";
import { EventAgendaItemService } from "../eventAgendaItemService.js";
import { EventAttachmentService } from "../eventAttachmentService.js";
import { EventMessageTemplateService } from "../eventMessageTemplateService.js";
import { EventPreparationTaskService } from "../eventPreparationTaskService.js";
import { EventService } from "../eventService.js";
import { HrDashboardService } from "../hrDashboardService.js";
import { PlaywrightRasterizer } from "../htmlRasterizer.js";
import { DEFAULT_POSTERS_DIR } from "../posterStorage.js";
import { PosterRenderer } from "../posterRenderer.js";
import { PrismaEmployeeRepository } from "../prismaRepository.js";
import { PrismaEventAgendaItemRepository } from "../prismaEventAgendaItemRepository.js";
import { PrismaEventAttachmentRepository } from "../prismaEventAttachmentRepository.js";
import { PrismaEventMessageTemplateRepository } from "../prismaEventMessageTemplateRepository.js";
import { PrismaEventPreparationTaskRepository } from "../prismaEventPreparationTaskRepository.js";
import { PrismaEventRepository } from "../prismaEventRepository.js";
import { PrismaInAppNotificationRepository } from "../prismaInAppNotificationRepository.js";
import { PrismaPosterApprovalRepository } from "../prismaPosterApprovalRepository.js";
import { PrismaPosterTemplateRepository } from "../prismaPosterTemplateRepository.js";
import { PrismaRunRecordRepository } from "../prismaRunRecordRepository.js";
import { mountAuthRoutes, requireAuth } from "./auth.js";
import { mountDigestDeliveryRoutes } from "./digestDeliveryRoutes.js";
import { mountAdminRoutes, UPLOADS_ROOT } from "./employeeAdminRoutes.js";
import { mountEventMessageTemplateRoutes } from "./eventMessageTemplateRoutes.js";
import { mountEventRoutes } from "./eventRoutes.js";
import { mountEventSubResourceRoutes } from "./eventSubResourceRoutes.js";
import { mountPosterTemplateRoutes } from "./posterTemplateRoutes.js";
import { createApp } from "./server.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT ? Number(process.env.PORT) : 3000;
const ADMIN_DIST_DIR = join(__dirname, "..", "..", "admin", "dist");

async function main() {
  const prisma = new PrismaClient();
  const repo = new PrismaEmployeeRepository(prisma);
  const runRecords = new PrismaRunRecordRepository(prisma);
  const approvals = new PrismaPosterApprovalRepository(prisma);
  const deliveries = new PrismaDeliveryRepository(prisma);
  const rasterizer = new PlaywrightRasterizer();
  const posterTemplates = new PrismaPosterTemplateRepository(prisma);
  const renderer = new PosterRenderer(repo, rasterizer, undefined, posterTemplates);
  const digestService = new DigestService(runRecords, approvals, repo, renderer, deliveries);

  const app = createApp(digestService, {
    postersDir: DEFAULT_POSTERS_DIR,
    publicDir: join(__dirname, "..", "..", "public"),
  });

  // Login/logout/session-check routes must be reachable without a session;
  // every other /api/* and /uploads route requires one.
  mountAuthRoutes(app);
  app.use("/api", requireAuth);
  app.use("/uploads", requireAuth, express.static(UPLOADS_ROOT));

  // HR admin dashboard: employee CRUD + dashboard stats, backed by the same
  // Postgres data the digest/scheduler/delivery pipeline already uses.
  const employeeService = new EmployeeService(repo);
  const dashboardService = new HrDashboardService(repo);
  mountAdminRoutes(app, { employeeService, dashboardService });
  mountPosterTemplateRoutes(app, { posterTemplates });

  // Add Event feature: event CRUD only here -- actual reminder sending runs
  // in the scheduler process (npm run scheduler), same split as the
  // birthday pipeline (API server mutates data, scheduler delivers).
  const eventRepo = new PrismaEventRepository(prisma);
  const eventService = new EventService(eventRepo);
  const eventNotifications = new PrismaInAppNotificationRepository(prisma);
  mountEventRoutes(app, { eventService, notifications: eventNotifications });

  const messageTemplates = new EventMessageTemplateService(new PrismaEventMessageTemplateRepository(prisma));
  mountEventMessageTemplateRoutes(app, { messageTemplates });

  // Add Event page sub-resources: agenda items, preparation tasks, attachments.
  const agendaItems = new EventAgendaItemService(new PrismaEventAgendaItemRepository(prisma), eventRepo);
  const preparationTasks = new EventPreparationTaskService(new PrismaEventPreparationTaskRepository(prisma), eventRepo);
  const attachments = new EventAttachmentService(new PrismaEventAttachmentRepository(prisma), eventRepo);
  mountEventSubResourceRoutes(app, { agendaItems, preparationTasks, attachments });

  // Lets "Approve" in the dashboard/digest page send the email in the same
  // click, instead of needing the separate `npm run deliver` CLI step.
  const channels = buildChannelsFromEnv();
  const deliveryService = channels.length > 0 ? new DeliveryService(channels, deliveries) : null;
  mountDigestDeliveryRoutes(app, { digestService, deliveryService, employees: repo });

  // The admin SPA itself stays unguarded -- it shows its own login screen
  // and only talks to the guarded /api/* routes once a session exists.
  app.use("/admin", express.static(ADMIN_DIST_DIR));

  app.listen(PORT, () => {
    console.log(`Digest API listening on http://localhost:${PORT}`);
    console.log(`HR admin dashboard at http://localhost:${PORT}/admin`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
