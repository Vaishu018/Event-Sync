import { Express, NextFunction, Request, Response } from "express";
import multer from "multer";
import { EventNotFoundError, ReminderNotFoundError, ReminderNotRetryableError } from "../eventRepository.js";
import { EventService, EventValidationError } from "../eventService.js";
import { EventListFilters, EventSortField, EventUpdateInput, NewEventInput, SortDirection } from "../eventTypes.js";
import { InAppNotificationRepository } from "../inAppNotificationRepository.js";

const MAX_EVENT_IMPORT_BYTES = 5 * 1024 * 1024;
const eventImportUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_EVENT_IMPORT_BYTES } });

export interface EventRouteDeps {
  eventService: EventService;
  notifications: InAppNotificationRepository;
}

function handleKnownErrors(err: unknown, res: Response, next: NextFunction): void {
  if (err instanceof EventValidationError) {
    res.status(400).json({ error: err.message, errors: err.errors });
    return;
  }
  if (err instanceof EventNotFoundError) {
    res.status(404).json({ error: err.message });
    return;
  }
  if (err instanceof ReminderNotFoundError) {
    res.status(404).json({ error: err.message });
    return;
  }
  if (err instanceof ReminderNotRetryableError) {
    res.status(409).json({ error: err.message });
    return;
  }
  next(err);
}

const SORT_FIELDS: EventSortField[] = ["eventDate", "createdAt", "name"];

function parseListFilters(query: Request["query"]): EventListFilters {
  const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);
  const num = (v: unknown): number | undefined => {
    const n = Number(v);
    return typeof v === "string" && v && Number.isFinite(n) && n > 0 ? n : undefined;
  };
  const sortByRaw = str(query.sortBy);
  const sortDirRaw = str(query.sortDir);
  return {
    category: str(query.category),
    status: str(query.status),
    search: str(query.search),
    dateFrom: str(query.dateFrom),
    dateTo: str(query.dateTo),
    sortBy: sortByRaw && SORT_FIELDS.includes(sortByRaw as EventSortField) ? (sortByRaw as EventSortField) : undefined,
    sortDir: sortDirRaw === "asc" || sortDirRaw === "desc" ? (sortDirRaw as SortDirection) : undefined,
    page: num(query.page),
    pageSize: num(query.pageSize),
  };
}

/** Mounts the Add Event feature's REST API (event CRUD, lifecycle actions, reminder retry, CSV export, and in-app notifications) onto an existing Express app. */
export function mountEventRoutes(app: Express, deps: EventRouteDeps): void {
  const { eventService, notifications } = deps;

  app.get("/api/events", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { events, total } = await eventService.listEvents(parseListFilters(req.query));
      res.json({ events, total });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/events/tags", async (_req: Request, res: Response, next: NextFunction) => {
    try {
      res.json({ tags: await eventService.listAllTags() });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/events/export", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const csv = await eventService.exportEventsCsv(parseListFilters(req.query));
      res.setHeader("Content-Type", "text/csv");
      res.setHeader("Content-Disposition", 'attachment; filename="events.csv"');
      res.send(csv);
    } catch (err) {
      next(err);
    }
  });

  /** Bulk event import from an uploaded .csv file -- see EventService.importFromCsv for recognized columns. */
  app.post("/api/events/import", eventImportUpload.single("file"), async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'A file is required (form field "file")' });
        return;
      }
      if (!req.file.originalname.toLowerCase().endsWith(".csv")) {
        res.status(400).json({ error: "Unsupported file type; upload a .csv file" });
        return;
      }
      res.json(await eventService.importFromCsv(req.file.buffer.toString("utf-8")));
    } catch (err) {
      next(err);
    }
  });

  /** A blank, correctly-headed CSV template that can be filled in and re-uploaded to /api/events/import. */
  app.get("/api/events/import/template", (_req: Request, res: Response) => {
    const header = "name,category,eventDate,eventTime,endDate,endTime,location,description,priority,status,isAllDay\n";
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", 'attachment; filename="events-import-template.csv"');
    res.send(header);
  });

  app.get("/api/events/:id", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const event = await eventService.findById(req.params.id as string);
      if (!event) {
        res.status(404).json({ error: "Event not found" });
        return;
      }
      res.json(event);
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/events", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = { ...(req.body as NewEventInput), createdBy: req.username ?? null };
      const event = await eventService.createEvent(input);
      res.status(201).json(event);
    } catch (err) {
      handleKnownErrors(err, res, next);
    }
  });

  app.put("/api/events/:id", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const event = await eventService.updateEvent(req.params.id as string, req.body as EventUpdateInput);
      res.json(event);
    } catch (err) {
      handleKnownErrors(err, res, next);
    }
  });

  app.delete("/api/events/:id", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const existing = await eventService.findById(req.params.id as string);
      if (!existing) {
        res.status(404).json({ error: "Event not found" });
        return;
      }
      await eventService.deleteEvent(req.params.id as string);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/events/:id/cancel", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const event = await eventService.cancelEvent(req.params.id as string);
      res.json(event);
    } catch (err) {
      handleKnownErrors(err, res, next);
    }
  });

  app.post("/api/events/:id/cancel-series", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await eventService.cancelSeriesFromEvent(req.params.id as string);
      res.json(result);
    } catch (err) {
      handleKnownErrors(err, res, next);
    }
  });

  app.post("/api/events/:id/duplicate", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const event = await eventService.duplicateEvent(req.params.id as string);
      res.status(201).json(event);
    } catch (err) {
      handleKnownErrors(err, res, next);
    }
  });

  app.post("/api/events/:id/reminders/:reminderId/retry", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const reminder = await eventService.retryReminder(req.params.reminderId as string);
      res.json(reminder);
    } catch (err) {
      handleKnownErrors(err, res, next);
    }
  });

  app.get("/api/notifications", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const unreadOnly = req.query.unreadOnly === "true";
      const limit = Number(req.query.limit);
      res.json({ notifications: await notifications.list({ unreadOnly, limit: Number.isFinite(limit) && limit > 0 ? limit : undefined }) });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/notifications/:id/read", async (req: Request, res: Response, next: NextFunction) => {
    try {
      await notifications.markRead(req.params.id as string);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });
}
