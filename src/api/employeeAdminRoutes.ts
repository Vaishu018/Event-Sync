import { Express, NextFunction, Request, Response } from "express";
import ExcelJS from "exceljs";
import { mkdirSync } from "node:fs";
import { readFile, unlink, writeFile } from "node:fs/promises";
import multer from "multer";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { daysUntilNextBirthday } from "../birthdayDetection.js";
import { DuplicateEmployeeError, EmployeeService, ValidationError } from "../employeeService.js";
import { HrDashboardService } from "../hrDashboardService.js";
import { keyOutSolidBackground } from "../photoBackgroundKey.js";
import { removeBackgroundIfNeeded } from "../photoBackgroundRemoval.js";
import { upscaleAndSharpenIfNeeded } from "../photoSharpen.js";
import { trimTransparentPadding } from "../photoTrim.js";
import { Employee, EmployeeUpdateInput, NewEmployeeInput } from "../types.js";
import { UPLOADS_ROOT } from "../uploadsPath.js";

export { UPLOADS_ROOT };
const EMPLOYEE_PHOTOS_DIR = join(UPLOADS_ROOT, "employee-photos");
const MAX_PHOTO_BYTES = 2 * 1024 * 1024; // client compresses before upload; this is a server-side backstop

mkdirSync(EMPLOYEE_PHOTOS_DIR, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: EMPLOYEE_PHOTOS_DIR,
    filename: (_req, file, cb) => {
      const ext = file.mimetype === "image/png" ? ".png" : ".jpg";
      cb(null, `${randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: MAX_PHOTO_BYTES },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype.startsWith("image/")) {
      cb(new Error("Only image files are allowed for a photo upload"));
      return;
    }
    cb(null, true);
  },
});

const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
const importUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_IMPORT_BYTES } });

function photoUrlForFilename(filename: string): string {
  return `/uploads/employee-photos/${filename}`;
}

/**
 * Runs every upload through four fixups, in order:
 *  1. Some background-removal tools export a flattened JPEG (no alpha
 *     support) with the removed area filled solid black/white instead of
 *     real transparency — keyed out to real transparency (converted to PNG).
 *  2. Anything still opaque (a plain photo, or a JPEG step 1 didn't touch)
 *     goes through real ML background removal, so HR never has to pre-cut
 *     photos themselves. A PNG that's already a cutout is left alone.
 *  3. Background-removed cutouts often ship with large transparent margins —
 *     trimmed so the poster's photo slot isn't mostly empty space.
 *  4. Low-resolution photos get stretched to fill that same slot on the
 *     2000px poster canvas, which the browser blurs noticeably — upscaled
 *     with a sharper kernel plus an unsharp mask when they're under-sized.
 * Mutates `file` in place (filename/path/mimetype) whenever the output ends
 * up as PNG so the caller's `photoUrlForFilename(file.filename)` picks up
 * the right extension.
 */
async function trimUploadedPhoto(file: Express.Multer.File): Promise<void> {
  let buffer: Buffer = await readFile(file.path);
  let becamePng = false;

  if (file.mimetype === "image/jpeg" || file.mimetype === "image/jpg") {
    const keyed = keyOutSolidBackground(buffer, file.mimetype);
    if (keyed) {
      buffer = trimTransparentPadding(keyed);
      becamePng = true;
    } else {
      const removed = await removeBackgroundIfNeeded(buffer, file.mimetype);
      if (removed) {
        buffer = trimTransparentPadding(removed);
        becamePng = true;
      }
    }
  } else if (file.mimetype === "image/png") {
    const removed = await removeBackgroundIfNeeded(buffer, file.mimetype);
    buffer = trimTransparentPadding(removed ?? buffer);
    if (removed) becamePng = true;
  }

  const sharpened = await upscaleAndSharpenIfNeeded(buffer);
  if (sharpened !== buffer) {
    buffer = sharpened;
    becamePng = true;
  }

  if (becamePng && file.mimetype !== "image/png") {
    const newPath = file.path.replace(/\.[^.]+$/, ".png");
    await writeFile(newPath, buffer);
    await unlink(file.path);
    file.filename = file.filename.replace(/\.[^.]+$/, ".png");
    file.path = newPath;
    file.mimetype = "image/png";
    return;
  }
  await writeFile(file.path, buffer);
}

async function deletePhotoFile(photoUrl: string | null): Promise<void> {
  if (!photoUrl || !photoUrl.startsWith("/uploads/employee-photos/")) return;
  const filename = photoUrl.slice("/uploads/employee-photos/".length);
  if (!filename || filename.includes("/") || filename.includes("..")) return;
  try {
    await unlink(join(EMPLOYEE_PHOTOS_DIR, filename));
  } catch {
    // Nothing to clean up, or already gone — not worth failing the request over.
  }
}

type SortField = "name" | "birthday" | "createdAt" | "department";
type SortDir = "asc" | "desc";

function sortEmployees(employees: Employee[], sortBy: SortField, sortDir: SortDir, now: Date): Employee[] {
  const direction = sortDir === "desc" ? -1 : 1;
  const sorted = [...employees].sort((a, b) => {
    switch (sortBy) {
      case "birthday":
        return (daysUntilNextBirthday(a.birthdate, now).daysUntil - daysUntilNextBirthday(b.birthdate, now).daysUntil) * direction;
      case "createdAt":
        return a.createdAt.localeCompare(b.createdAt) * direction;
      case "department":
        return (a.department ?? "").localeCompare(b.department ?? "") * direction;
      case "name":
      default:
        return a.fullName.localeCompare(b.fullName) * direction;
    }
  });
  return sorted;
}

function filterEmployees(employees: Employee[], query: Request["query"]): Employee[] {
  let result = employees;

  const search = typeof query.search === "string" ? query.search.trim().toLowerCase() : "";
  if (search) {
    result = result.filter(
      (e) =>
        e.fullName.toLowerCase().includes(search) ||
        e.employeeCode.toLowerCase().includes(search) ||
        (e.email ?? "").toLowerCase().includes(search)
    );
  }

  const department = typeof query.department === "string" ? query.department.trim() : "";
  if (department) {
    result = result.filter((e) => e.department === department);
  }

  const birthMonth = typeof query.birthMonth === "string" ? Number(query.birthMonth) : NaN;
  if (Number.isInteger(birthMonth) && birthMonth >= 1 && birthMonth <= 12) {
    result = result.filter((e) => Number(e.birthdate.split("-")[1]) === birthMonth);
  }

  return result;
}

function parseEmployeeFormBody(body: Record<string, unknown>): NewEmployeeInput {
  const str = (v: unknown): string => (typeof v === "string" ? v : "");
  return {
    fullName: str(body.fullName),
    birthdate: str(body.birthdate),
    department: str(body.department) || null,
    designation: str(body.designation) || null,
    email: str(body.email) || null,
    phone: str(body.phone) || null,
    posterTemplateId: str(body.posterTemplateId) || null,
  };
}

export interface AdminRouteDeps {
  employeeService: EmployeeService;
  dashboardService: HrDashboardService;
}

/** Mounts the HR admin dashboard's REST API (employee CRUD + dashboard stats) and static photo serving onto an existing Express app. */
export function mountAdminRoutes(app: Express, deps: AdminRouteDeps): void {
  const { employeeService, dashboardService } = deps;

  app.get("/api/dashboard", async (_req: Request, res: Response, next: NextFunction) => {
    try {
      res.json(await dashboardService.getStats());
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/dashboard/birthdays", async (_req: Request, res: Response, next: NextFunction) => {
    try {
      res.json(await dashboardService.getBirthdayLists());
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/employees", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const all = await employeeService.listAll();
      const filtered = filterEmployees(all, req.query);
      const sortBy = (typeof req.query.sortBy === "string" ? req.query.sortBy : "birthday") as SortField;
      const sortDir = (typeof req.query.sortDir === "string" ? req.query.sortDir : "asc") as SortDir;
      res.json({ employees: sortEmployees(filtered, sortBy, sortDir, new Date()) });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/employees/:id", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const employee = await employeeService.findById(req.params.id as string);
      if (!employee) {
        res.status(404).json({ error: "Employee not found" });
        return;
      }
      res.json(employee);
    } catch (err) {
      next(err);
    }
  });

  app.post("/api/employees", upload.single("photo"), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = parseEmployeeFormBody(req.body as Record<string, unknown>);
      if (req.file) {
        await trimUploadedPhoto(req.file);
        input.photoUrl = photoUrlForFilename(req.file.filename);
      }
      const employee = await employeeService.createEmployee(input);
      res.status(201).json(employee);
    } catch (err) {
      if (req.file) await deletePhotoFile(photoUrlForFilename(req.file.filename));
      handleKnownErrors(err, res, next);
    }
  });

  app.put("/api/employees/:id", upload.single("photo"), async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = parseEmployeeFormBody(req.body as Record<string, unknown>);
      const update: EmployeeUpdateInput = {
        fullName: parsed.fullName,
        birthdate: parsed.birthdate,
        department: parsed.department,
        designation: parsed.designation,
        email: parsed.email,
        phone: parsed.phone,
        posterTemplateId: parsed.posterTemplateId,
      };

      let previousPhotoUrl: string | null = null;
      if (req.file) {
        await trimUploadedPhoto(req.file);
        const existing = await employeeService.findById(req.params.id as string);
        previousPhotoUrl = existing?.photoUrl ?? null;
        update.photoUrl = photoUrlForFilename(req.file.filename);
      }

      const employee = await employeeService.updateEmployee(req.params.id as string, update);
      if (req.file && previousPhotoUrl) await deletePhotoFile(previousPhotoUrl);
      res.json(employee);
    } catch (err) {
      if (req.file) await deletePhotoFile(photoUrlForFilename(req.file.filename));
      handleKnownErrors(err, res, next);
    }
  });

  app.delete("/api/employees/:id", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const existing = await employeeService.findById(req.params.id as string);
      if (!existing) {
        res.status(404).json({ error: "Employee not found" });
        return;
      }
      await employeeService.deleteEmployee(req.params.id as string);
      await deletePhotoFile(existing.photoUrl);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  /** Bulk employee import from an uploaded .xlsx or .csv file — see EmployeeService.importFromXlsx/importFromCsv for recognized columns. */
  app.post("/api/employees/import", importUpload.single("file"), async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'A file is required (form field "file")' });
        return;
      }
      const filename = req.file.originalname.toLowerCase();
      if (filename.endsWith(".xlsx")) {
        res.json(await employeeService.importFromXlsx(req.file.buffer));
      } else if (filename.endsWith(".csv")) {
        res.json(await employeeService.importFromCsv(req.file.buffer.toString("utf-8")));
      } else {
        res.status(400).json({ error: "Unsupported file type; upload a .xlsx or .csv file" });
      }
    } catch (err) {
      if (err instanceof Error && /invalid|corrupt|zip/i.test(err.message)) {
        res.status(400).json({ error: `Could not read that file: ${err.message}` });
        return;
      }
      next(err);
    }
  });

  /** A blank, correctly-headed .xlsx workbook HR can fill in and re-upload to /api/employees/import. */
  app.get("/api/employees/import/template", async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet("Employees");
      sheet.columns = [
        { header: "Name", key: "fullName", width: 24 },
        { header: "Department", key: "department", width: 20 },
        { header: "Email", key: "email", width: 28 },
        { header: "WhatsApp Number", key: "phone", width: 20 },
        { header: "Date of Birth", key: "birthdate", width: 16 },
      ];
      sheet.addRow({
        fullName: "Ada Lovelace",
        department: "Engineering",
        email: "ada@example.com",
        phone: "+1 555-123-4567",
        birthdate: "1990-08-15",
      });
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", 'attachment; filename="employee-import-template.xlsx"');
      await workbook.xlsx.write(res);
      res.end();
    } catch (err) {
      next(err);
    }
  });
}

function handleKnownErrors(err: unknown, res: Response, next: NextFunction): void {
  if (err instanceof ValidationError) {
    res.status(400).json({ error: err.message, fields: err.errors });
    return;
  }
  if (err instanceof DuplicateEmployeeError) {
    res.status(409).json({ error: err.message });
    return;
  }
  if (err instanceof Error && err.message.includes("Only image files")) {
    res.status(400).json({ error: err.message });
    return;
  }
  next(err);
}
