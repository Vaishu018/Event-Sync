import { Express, NextFunction, Request, Response } from "express";
import { EventMessageTemplateNotFoundError } from "../eventMessageTemplateRepository.js";
import { EventMessageTemplateService, EventMessageTemplateValidationError } from "../eventMessageTemplateService.js";
import { EventMessageTemplateUpdateInput, NewEventMessageTemplateInput } from "../eventMessageTemplateTypes.js";
import { AVAILABLE_PLACEHOLDERS, renderEventMessage } from "../eventMessageTemplate.js";

export interface EventMessageTemplateRouteDeps {
  messageTemplates: EventMessageTemplateService;
}

function handleKnownErrors(err: unknown, res: Response, next: NextFunction): void {
  if (err instanceof EventMessageTemplateValidationError) {
    res.status(400).json({ error: err.message, errors: err.errors });
    return;
  }
  if (err instanceof EventMessageTemplateNotFoundError) {
    res.status(404).json({ error: err.message });
    return;
  }
  next(err);
}

/** Mounts the message-template library REST API (CRUD + duplicate + a live preview render) onto an existing Express app. */
export function mountEventMessageTemplateRoutes(app: Express, deps: EventMessageTemplateRouteDeps): void {
  const { messageTemplates } = deps;

  app.get("/api/event-message-templates", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const category = typeof req.query.category === "string" ? req.query.category : undefined;
      res.json({ templates: await messageTemplates.listTemplates(category), placeholders: AVAILABLE_PLACEHOLDERS });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/event-message-templates", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const template = await messageTemplates.createTemplate(req.body as NewEventMessageTemplateInput);
      res.status(201).json(template);
    } catch (err) {
      handleKnownErrors(err, res, next);
    }
  });

  app.put("/api/event-message-templates/:id", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const template = await messageTemplates.updateTemplate(req.params.id as string, req.body as EventMessageTemplateUpdateInput);
      res.json(template);
    } catch (err) {
      handleKnownErrors(err, res, next);
    }
  });

  app.post("/api/event-message-templates/:id/duplicate", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const template = await messageTemplates.duplicateTemplate(req.params.id as string);
      res.status(201).json(template);
    } catch (err) {
      handleKnownErrors(err, res, next);
    }
  });

  app.delete("/api/event-message-templates/:id", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const existing = await messageTemplates.findById(req.params.id as string);
      if (!existing) {
        res.status(404).json({ error: "Message template not found" });
        return;
      }
      await messageTemplates.deleteTemplate(req.params.id as string);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  /**
   * Live preview: renders a subject/body (either a saved template's, or a
   * draft the user hasn't saved yet) against real event field values, so
   * "Preview" in the Add Event form shows the actual text that would be
   * sent, not a guess -- same substitution function the real reminder
   * processor uses at send time.
   */
  app.post("/api/event-message-templates/preview", (req: Request, res: Response) => {
    const body = req.body as { subject?: unknown; body?: unknown; event?: Record<string, unknown> };
    const subject = typeof body.subject === "string" ? body.subject : "";
    const text = typeof body.body === "string" ? body.body : "";
    const event = body.event ?? {};
    const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
    const rendered = renderEventMessage(
      { subject, body: text },
      {
        name: str(event.name) ?? "",
        category: str(event.category) ?? "",
        eventDate: str(event.eventDate) ?? "",
        eventTime: str(event.eventTime),
        location: str(event.location),
        organizer: str(event.organizer),
      }
    );
    res.json(rendered);
  });
}
