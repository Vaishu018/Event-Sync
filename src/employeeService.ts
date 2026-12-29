import { parse } from "csv-parse/sync";
import ExcelJS from "exceljs";
import { EmployeeRepository } from "./repository.js";
import { Employee, EmployeeUpdateInput, ImportResult, NewEmployeeInput } from "./types.js";
import { validateEmployeeInput, validateEmployeeUpdateInput } from "./validation.js";

export class ValidationError extends Error {
  constructor(public readonly errors: string[]) {
    super(`Invalid employee input: ${errors.join("; ")}`);
    this.name = "ValidationError";
  }
}

export class DuplicateEmployeeError extends Error {
  constructor(fullName: string, birthdate: string) {
    super(`An employee named "${fullName}" with birthdate ${birthdate} already exists`);
    this.name = "DuplicateEmployeeError";
  }
}

export class EmployeeService {
  constructor(private readonly repo: EmployeeRepository) {}

  /** Defaults timezone to "UTC" when omitted — the HR admin dashboard doesn't ask for one. */
  async createEmployee(input: NewEmployeeInput): Promise<Employee> {
    const normalized: NewEmployeeInput = { ...input, timezone: input.timezone?.trim() || "UTC" };
    const errors = validateEmployeeInput(normalized);
    if (errors.length > 0) throw new ValidationError(errors);

    const existing = await this.repo.findByNameAndBirthdate(normalized.fullName, normalized.birthdate);
    if (existing) throw new DuplicateEmployeeError(normalized.fullName, normalized.birthdate);

    return this.repo.create(normalized);
  }

  /** Validated partial update — e.g. correcting a typo'd birthdate/timezone or attaching a photo after the fact. */
  async updateEmployee(employeeId: string, input: EmployeeUpdateInput): Promise<Employee> {
    const errors = validateEmployeeUpdateInput(input);
    if (errors.length > 0) throw new ValidationError(errors);

    return this.repo.update(employeeId, input);
  }

  async setOptOut(employeeId: string, optedOut: boolean): Promise<Employee> {
    return this.repo.setOptOut(employeeId, optedOut);
  }

  /** Permanently removes an employee record — used by the HR admin dashboard's delete action. */
  async deleteEmployee(employeeId: string): Promise<void> {
    return this.repo.delete(employeeId);
  }

  /** Returns all employees eligible for birthday processing (i.e., excludes opted-out). */
  async listEligible(): Promise<Employee[]> {
    return this.repo.list({ includeOptedOut: false });
  }

  /** Every employee regardless of opt-out status — for the HR admin dashboard's management views. */
  async listAll(): Promise<Employee[]> {
    return this.repo.list({ includeOptedOut: true });
  }

  async findById(employeeId: string): Promise<Employee | null> {
    return this.repo.findById(employeeId);
  }

  async getEmployeesWithBirthdayOn(month: number, day: number): Promise<Employee[]> {
    return this.repo.findByBirthdayMonthDay(month, day);
  }

  /**
   * Bulk-imports employees from CSV text. Recognized columns (case/spacing-insensitive,
   * see FIELD_ALIASES): fullName/Name, birthdate/"Date of Birth"/DOB, department,
   * email, phone/"WhatsApp Number", timezone (optional, defaults to UTC), photoUrl
   * (optional). Each row is validated independently — a bad row is reported in
   * `failed` without aborting the batch.
   */
  async importFromCsv(csvText: string): Promise<ImportResult> {
    const rows: Record<string, string>[] = parse(csvText, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
    });
    return this.importRows(rows);
  }

  /** Same recognized columns as importFromCsv, read from the first sheet of an uploaded .xlsx workbook. */
  async importFromXlsx(buffer: Buffer): Promise<ImportResult> {
    const rows = await parseXlsxRows(buffer);
    return this.importRows(rows);
  }

  private async importRows(rawRows: Record<string, string>[]): Promise<ImportResult> {
    const result: ImportResult = { created: [], failed: [] };
    const seenInBatch = new Set<string>();

    for (let i = 0; i < rawRows.length; i++) {
      const raw = rawRows[i]!;
      const input = normalizeImportRow(raw);
      const errors = validateEmployeeInput(input);

      if (errors.length === 0) {
        const dedupeKey = `${input.fullName ?? ""}|${input.birthdate ?? ""}`.toLowerCase();
        if (seenInBatch.has(dedupeKey)) {
          errors.push("duplicate row within this import batch (same fullName + birthdate)");
        } else {
          const existing = await this.repo.findByNameAndBirthdate(
            input.fullName as string,
            input.birthdate as string
          );
          if (existing) {
            errors.push("employee with this fullName + birthdate already exists in the system");
          }
        }
      }

      if (errors.length > 0) {
        result.failed.push({ row: i + 1, input: raw, errors });
        continue;
      }

      seenInBatch.add(`${input.fullName ?? ""}|${input.birthdate ?? ""}`.toLowerCase());
      const created = await this.repo.create(input as NewEmployeeInput);
      result.created.push(created);
    }

    return result;
  }
}

/** Recognized import column headers, normalized (lowercased, non-alphanumerics stripped) to the NewEmployeeInput field they map to. */
const FIELD_ALIASES: Record<string, "fullName" | "birthdate" | "department" | "email" | "phone" | "timezone" | "photoUrl"> = {
  fullname: "fullName",
  name: "fullName",
  employeename: "fullName",
  birthdate: "birthdate",
  dateofbirth: "birthdate",
  dob: "birthdate",
  department: "department",
  dept: "department",
  email: "email",
  emailaddress: "email",
  phone: "phone",
  phonenumber: "phone",
  whatsapp: "phone",
  whatsappnumber: "phone",
  timezone: "timezone",
  photourl: "photoUrl",
  photo: "photoUrl",
};

function normalizeHeader(header: string): string {
  return header.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Maps a raw imported row (arbitrary/human-friendly headers) onto NewEmployeeInput fields, defaulting timezone to UTC when omitted. */
function normalizeImportRow(raw: Record<string, string>): Partial<NewEmployeeInput> {
  const input: Partial<NewEmployeeInput> = {};
  for (const [header, value] of Object.entries(raw)) {
    const field = FIELD_ALIASES[normalizeHeader(header)];
    if (!field || typeof value !== "string") continue;
    const trimmed = value.trim();
    if (!trimmed) continue;
    input[field] = trimmed;
  }
  if (!input.timezone) input.timezone = "UTC";
  return input;
}

/** Reads the first worksheet of an .xlsx workbook into the same row shape csv-parse produces: one object per row, keyed by header. */
async function parseXlsxRows(buffer: Buffer): Promise<Record<string, string>[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  const worksheet = workbook.worksheets[0];
  if (!worksheet) return [];

  const headers: string[] = [];
  worksheet.getRow(1).eachCell({ includeEmpty: false }, (cell, colNumber) => {
    headers[colNumber] = cellToString(cell.value);
  });

  const rows: Record<string, string>[] = [];
  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const record: Record<string, string> = {};
    let hasValue = false;
    for (let col = 1; col < headers.length; col++) {
      const header = headers[col];
      if (!header) continue;
      const value = cellToString(row.getCell(col).value);
      record[header] = value;
      if (value) hasValue = true;
    }
    if (hasValue) rows.push(record);
  });
  return rows;
}

function cellToString(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) {
    const year = value.getUTCFullYear();
    const month = String(value.getUTCMonth() + 1).padStart(2, "0");
    const day = String(value.getUTCDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }
  if (typeof value === "object") {
    if ("text" in value && typeof value.text === "string") return value.text;
    if ("result" in value && value.result !== undefined) return cellToString(value.result as ExcelJS.CellValue);
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((rt) => rt.text).join("");
    }
    return "";
  }
  return String(value);
}
