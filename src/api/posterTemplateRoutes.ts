import { Express, NextFunction, Request, Response } from "express";
import { mkdirSync } from "node:fs";
import { unlink } from "node:fs/promises";
import multer from "multer";
import { randomUUID } from "node:crypto";
import { basename, join } from "node:path";
import { PosterTemplateNotFoundError, PosterTemplateRepository } from "../posterTemplateRepository.js";
import { PosterTemplate } from "../posterTemplateTypes.js";
import { UPLOADS_ROOT } from "../uploadsPath.js";

const POSTER_TEMPLATES_DIR = join(UPLOADS_ROOT, "poster-templates");
const MAX_TEMPLATE_BYTES = 5 * 1024 * 1024;

mkdirSync(POSTER_TEMPLATES_DIR, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: POSTER_TEMPLATES_DIR,
    filename: (_req, file, cb) => {
      const ext = file.mimetype === "image/png" ? ".png" : ".jpg";
      cb(null, `${randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: MAX_TEMPLATE_BYTES },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype.startsWith("image/")) {
      cb(new Error("Only image files are allowed for a poster template"));
      return;
    }
    cb(null, true);
  },
});

/** Adds a browser-servable URL alongside the filesystem path PosterRenderer reads directly. */
function toApiTemplate(t: PosterTemplate): PosterTemplate & { imageUrl: string } {
  return { ...t, imageUrl: `/uploads/poster-templates/${basename(t.imagePath)}` };
}

export interface PosterTemplateRouteDeps {
  posterTemplates: PosterTemplateRepository;
}

/** Mounts the HR poster-library REST API (upload/list/delete/set-default) onto an existing Express app. */
export function mountPosterTemplateRoutes(app: Express, deps: PosterTemplateRouteDeps): void {
  const { posterTemplates } = deps;

  app.get("/api/poster-templates", async (_req: Request, res: Response, next: NextFunction) => {
    try {
      res.json({ templates: (await posterTemplates.list()).map(toApiTemplate) });
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/poster-templates", upload.single("image"), async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'An image is required (form field "image")' });
        return;
      }
      const rawName = typeof req.body.name === "string" ? req.body.name.trim() : "";
      const name = rawName || req.file.originalname;
      const template = await posterTemplates.create({ name, imagePath: req.file.path });
      res.status(201).json(toApiTemplate(template));
    } catch (err) {
      if (req.file) await unlink(req.file.path).catch(() => {});
      if (err instanceof Error && err.message.includes("Only image files")) {
        res.status(400).json({ error: err.message });
        return;
      }
      next(err);
    }
  });

  app.post("/api/poster-templates/:id/default", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const template = await posterTemplates.setDefault(req.params.id as string);
      res.json(toApiTemplate(template));
    } catch (err) {
      if (err instanceof PosterTemplateNotFoundError) {
        res.status(404).json({ error: err.message });
        return;
      }
      next(err);
    }
  });

  app.delete("/api/poster-templates/:id", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const existing = await posterTemplates.findById(req.params.id as string);
      if (!existing) {
        res.status(404).json({ error: "Poster template not found" });
        return;
      }
      await posterTemplates.delete(req.params.id as string);
      await unlink(existing.imagePath).catch(() => {});
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });
}
