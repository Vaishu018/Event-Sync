import { Express, NextFunction, Request, Response } from "express";
import { mkdirSync } from "node:fs";
import { unlink } from "node:fs/promises";
import multer from "multer";
import { randomUUID } from "node:crypto";
import { extname, join } from "node:path";
import { EventAgendaItemService, EventAgendaItemValidationError } from "../eventAgendaItemService.js";
import { EventAgendaItemNotFoundError } from "../eventAgendaItemRepository.js";
import { EventAttachmentService } from "../eventAttachmentService.js";
import { EventAttachmentNotFoundError } from "../eventAttachmentRepository.js";
import { EventNotFoundError } from "../eventRepository.js";
import { EventPreparationTaskService, EventPreparationTaskValidationError } from "../eventPreparationTaskService.js";
import { EventPreparationTaskNotFoundError } from "../eventPreparationTaskRepository.js";
import { EventAgendaItemInput, EventPreparationTaskUpdateInput, NewEventPreparationTaskInput } from "../eventTypes.js";
import { UPLOADS_ROOT } from "../uploadsPath.js";

export interface EventSubResourceRouteDeps {
  agendaItems: EventAgendaItemService;
  preparationTasks: EventPreparationTaskService;
  attachments: EventAttachmentService;
}

const EVENT_ATTACHMENTS_DIR = join(UPLOADS_ROOT, "event-attachments");
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const ALLOWED_ATTACHMENT_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
  "text/csv",
]);

mkdirSync(EVENT_ATTACHMENTS_DIR, { recursive: true });

const attachmentUpload = multer({
  storage: multer.diskStorage({
    destination: EVENT_ATTACHMENTS_DIR,
    filename: (_req, file, cb) => cb(null, `${randomUUID()}${extname(file.originalname).slice(0, 10)}`),
  }),
  limits: { fileSize: MAX_ATTACHMENT_BYTES },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_ATTACHMENT_TYPES.has(file.mimetype)) {
      cb(new Error(`File type "${file.mimetype}" is not allowed`));
      return;
    }
    cb(null, true);
  },
});

function attachmentUrlForFilename(filename: string): string {
  return `/uploads/event-attachments/${filename}`;
}

function handleKnownErrors(err: unknown, res: Response, next: NextFunction): void {
  if (err instanceof EventAgendaItemValidationError || err instanceof EventPreparationTaskValidationError) {
    res.status(400).json({ error: err.message, errors: err.errors });
    return;
  }
  if (
    err instanceof EventNotFoundError ||
    err instanceof EventAgendaItemNotFoundError ||
    err instanceof EventPreparationTaskNotFoundError ||
    err instanceof EventAttachmentNotFoundError
  ) {
    res.status(404).json({ error: err.message });
    return;
  }
  next(err);
}

/** Mounts the Add Event page's smaller sub-resources (agenda items, preparation tasks, attachments) onto an existing Express app. */
export function mountEventSubResourceRoutes(app: Express, deps: EventSubResourceRouteDeps): void {
  const { agendaItems, preparationTasks, attachments } = deps;

  // --- Agenda items ---------------------------------------------------

  app.get("/api/events/:eventId/agenda-items", async (req: Request, res: Response, next: NextFunction) => {
    try {
      res.json({ items: await agendaItems.listItems(req.params.eventId as string) });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/events/:eventId/agenda-items", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const item = await agendaItems.addItem(req.params.eventId as string, req.body as EventAgendaItemInput);
      res.status(201).json(item);
    } catch (err) {
      handleKnownErrors(err, res, next);
    }
  });

  app.put("/api/agenda-items/:id", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const item = await agendaItems.updateItem(req.params.id as string, req.body as Partial<EventAgendaItemInput>);
      res.json(item);
    } catch (err) {
      handleKnownErrors(err, res, next);
    }
  });

  app.delete("/api/agenda-items/:id", async (req: Request, res: Response, next: NextFunction) => {
    try {
      await agendaItems.deleteItem(req.params.id as string);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  // --- Preparation tasks ------------------------------------------------

  app.get("/api/events/:eventId/preparation-tasks", async (req: Request, res: Response, next: NextFunction) => {
    try {
      res.json({ tasks: await preparationTasks.listTasks(req.params.eventId as string) });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/events/:eventId/preparation-tasks", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const task = await preparationTasks.createTask(req.params.eventId as string, req.body as NewEventPreparationTaskInput);
      res.status(201).json(task);
    } catch (err) {
      handleKnownErrors(err, res, next);
    }
  });

  app.put("/api/preparation-tasks/:id", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const task = await preparationTasks.updateTask(req.params.id as string, req.body as EventPreparationTaskUpdateInput);
      res.json(task);
    } catch (err) {
      handleKnownErrors(err, res, next);
    }
  });

  app.delete("/api/preparation-tasks/:id", async (req: Request, res: Response, next: NextFunction) => {
    try {
      await preparationTasks.deleteTask(req.params.id as string);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  // --- Attachments --------------------------------------------------------

  app.get("/api/events/:eventId/attachments", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const list = await attachments.listAttachments(req.params.eventId as string);
      res.json({ attachments: list.map((a) => ({ ...a, url: attachmentUrlForFilename(a.storedFilename) })) });
    } catch (err) {
      next(err);
    }
  });

  app.post(
    "/api/events/:eventId/attachments",
    (req: Request, res: Response, next: NextFunction) => {
      attachmentUpload.single("file")(req, res, (err: unknown) => {
        if (err) {
          res.status(400).json({ error: err instanceof Error ? err.message : "Upload failed" });
          return;
        }
        next();
      });
    },
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.file) {
          res.status(400).json({ error: "A file is required" });
          return;
        }
        const attachment = await attachments.addAttachment(req.params.eventId as string, {
          originalName: req.file.originalname,
          storedFilename: req.file.filename,
          mimeType: req.file.mimetype,
          sizeBytes: req.file.size,
        });
        res.status(201).json({ ...attachment, url: attachmentUrlForFilename(attachment.storedFilename) });
      } catch (err) {
        handleKnownErrors(err, res, next);
      }
    }
  );

  app.delete("/api/attachments/:id", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const deleted = await attachments.deleteAttachment(req.params.id as string);
      await unlink(join(EVENT_ATTACHMENTS_DIR, deleted.storedFilename)).catch(() => {});
      res.status(204).end();
    } catch (err) {
      handleKnownErrors(err, res, next);
    }
  });
}
