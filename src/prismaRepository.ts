import type { Employee as PrismaEmployee, PrismaClient } from "@prisma/client";
import { EmployeeRepository } from "./repository.js";
import { Employee, EmployeeUpdateInput, NewEmployeeInput } from "./types.js";

function dateStringToUtcDate(dateStr: string): Date {
  const [year, month, day] = dateStr.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, day));
}

function utcDateToDateString(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function toDomain(row: PrismaEmployee): Employee {
  return {
    id: row.id,
    employeeCode: `EMP${String(row.employeeSeq).padStart(4, "0")}`,
    fullName: row.fullName,
    birthdate: utcDateToDateString(row.birthdate),
    timezone: row.timezone,
    photoUrl: row.photoUrl,
    department: row.department,
    designation: row.designation,
    email: row.email,
    phone: row.phone,
    optedOut: row.optedOut,
    posterTemplateId: row.posterTemplateId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Production implementation of EmployeeRepository, backed by Postgres via Prisma. */
export class PrismaEmployeeRepository implements EmployeeRepository {
  constructor(private readonly client: PrismaClient) {}

  async create(input: NewEmployeeInput): Promise<Employee> {
    const row = await this.client.employee.create({
      data: {
        fullName: input.fullName,
        birthdate: dateStringToUtcDate(input.birthdate),
        timezone: input.timezone ?? "UTC",
        photoUrl: input.photoUrl ?? null,
        department: input.department ?? null,
        designation: input.designation ?? null,
        email: input.email ?? null,
        phone: input.phone ?? null,
        posterTemplateId: input.posterTemplateId ?? null,
      },
    });
    return toDomain(row);
  }

  async update(id: string, input: EmployeeUpdateInput): Promise<Employee> {
    const row = await this.client.employee.update({
      where: { id },
      data: {
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.birthdate !== undefined ? { birthdate: dateStringToUtcDate(input.birthdate) } : {}),
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        ...(input.photoUrl !== undefined ? { photoUrl: input.photoUrl } : {}),
        ...(input.department !== undefined ? { department: input.department } : {}),
        ...(input.designation !== undefined ? { designation: input.designation } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.posterTemplateId !== undefined ? { posterTemplateId: input.posterTemplateId } : {}),
      },
    });
    return toDomain(row);
  }

  async findById(id: string): Promise<Employee | null> {
    const row = await this.client.employee.findUnique({ where: { id } });
    return row ? toDomain(row) : null;
  }

  async list(options?: { includeOptedOut?: boolean }): Promise<Employee[]> {
    const rows = await this.client.employee.findMany({
      where: options?.includeOptedOut ? {} : { optedOut: false },
      orderBy: { fullName: "asc" },
    });
    return rows.map(toDomain);
  }

  async setOptOut(id: string, optedOut: boolean): Promise<Employee> {
    const row = await this.client.employee.update({ where: { id }, data: { optedOut } });
    return toDomain(row);
  }

  async findByBirthdayMonthDay(month: number, day: number): Promise<Employee[]> {
    // Postgres-specific: extract month/day from the stored date, excluding opted-out employees.
    const rows = await this.client.$queryRaw<PrismaEmployee[]>`
      SELECT * FROM "Employee"
      WHERE "optedOut" = false
        AND EXTRACT(MONTH FROM "birthdate") = ${month}
        AND EXTRACT(DAY FROM "birthdate") = ${day}
    `;
    return rows.map(toDomain);
  }

  async findByNameAndBirthdate(fullName: string, birthdate: string): Promise<Employee | null> {
    const row = await this.client.employee.findFirst({
      where: {
        fullName: { equals: fullName.trim(), mode: "insensitive" },
        birthdate: dateStringToUtcDate(birthdate),
      },
    });
    return row ? toDomain(row) : null;
  }

  async delete(id: string): Promise<void> {
    await this.client.employee.delete({ where: { id } });
  }
}
