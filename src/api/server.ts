import express, { Express, NextFunction, Request, Response } from "express";
import { DigestService, RegenerationFailedError } from "../digestService.js";
import { PosterApprovalNotFoundError } from "../posterApprovalRepository.js";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export interface CreateAppOptions {
  postersDir: string;
  publicDir: string;
}

export function createApp(digestService: DigestService, options: CreateAppOptions): Express {
  const app = express();
  app.use(express.json());
  app.use("/posters", express.static(options.postersDir));
  app.use(express.static(options.publicDir, { index: "digest.html" }));

  app.get("/digest/:date", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { date } = req.params as { date: string };
      if (!date || !DATE_PATTERN.test(date)) {
        res.status(400).json({ error: "date must be YYYY-MM-DD" });
        return;
      }
      const entries = await digestService.getDigestForDate(date);
      res.json({ date, entries });
    } catch (err) {
      next(err);
    }
  });

  app.post("/digest/:date/:employeeId/approve", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { date, employeeId } = req.params as { date: string; employeeId: string };
      const actor = requireActor(req, res);
      if (!actor) return;
      const approval = await digestService.approve(date, employeeId, actor);
      res.json(approval);
    } catch (err) {
      handleKnownErrors(err, res, next);
    }
  });

  app.post("/digest/:date/:employeeId/skip", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { date, employeeId } = req.params as { date: string; employeeId: string };
      const actor = requireActor(req, res);
      if (!actor) return;
      const approval = await digestService.skip(date, employeeId, actor);
      res.json(approval);
    } catch (err) {
      handleKnownErrors(err, res, next);
    }
  });

  app.post("/digest/:date/:employeeId/regenerate", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { date, employeeId } = req.params as { date: string; employeeId: string };
      const actor = requireActor(req, res);
      if (!actor) return;
      const approval = await digestService.regenerate(date, employeeId, actor);
      res.json(approval);
    } catch (err) {
      handleKnownErrors(err, res, next);
    }
  });

  app.post("/digest/:date/:employeeId/delete", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { date, employeeId } = req.params as { date: string; employeeId: string };
      const actor = requireActor(req, res);
      if (!actor) return;
      const approval = await digestService.deleteEntry(date, employeeId, actor);
      res.json(approval);
    } catch (err) {
      handleKnownErrors(err, res, next);
    }
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  });

  return app;
}

function requireActor(req: Request, res: Response): string | null {
  const actor = (req.body as { actor?: unknown } | undefined)?.actor;
  if (typeof actor !== "string" || actor.trim().length === 0) {
    res.status(400).json({ error: "actor is required in the request body" });
    return null;
  }
  return actor;
}

function handleKnownErrors(err: unknown, res: Response, next: NextFunction): void {
  if (err instanceof PosterApprovalNotFoundError) {
    res.status(404).json({ error: err.message });
    return;
  }
  if (err instanceof RegenerationFailedError) {
    res.status(422).json({ error: err.message });
    return;
  }
  next(err);
}
