import { randomUUID } from "node:crypto";
import { EmployeeRepository } from "./repository.js";
import { Employee, EmployeeUpdateInput, NewEmployeeInput } from "./types.js";

/**
 * In-memory implementation of EmployeeRepository. Used in unit tests and
 * local development so business logic can be exercised without a live
 * Postgres connection. PrismaEmployeeRepository is the production implementation.
 */
export class InMemoryEmployeeRepository implements EmployeeRepository {
  private employees = new Map<string, Employee>();
  private nextSeq = 1;

  async create(input: NewEmployeeInput): Promise<Employee> {
    const now = new Date().toISOString();
    const employee: Employee = {
      id: randomUUID(),
      employeeCode: `EMP${String(this.nextSeq++).padStart(4, "0")}`,
      fullName: input.fullName,
      birthdate: input.birthdate,
      timezone: input.timezone ?? "UTC",
      photoUrl: input.photoUrl ?? null,
      department: input.department ?? null,
      designation: input.designation ?? null,
      email: input.email ?? null,
      phone: input.phone ?? null,
      optedOut: false,
      posterTemplateId: input.posterTemplateId ?? null,
      createdAt: now,
      updatedAt: now,
    };
    this.employees.set(employee.id, employee);
    return employee;
  }

  async update(id: string, input: EmployeeUpdateInput): Promise<Employee> {
    const existing = this.employees.get(id);
    if (!existing) throw new Error(`Employee ${id} not found`);
    const updated: Employee = {
      ...existing,
      ...input,
      updatedAt: new Date().toISOString(),
    };
    this.employees.set(id, updated);
    return updated;
  }

  async findById(id: string): Promise<Employee | null> {
    return this.employees.get(id) ?? null;
  }

  async list(options?: { includeOptedOut?: boolean }): Promise<Employee[]> {
    const all = Array.from(this.employees.values());
    if (options?.includeOptedOut) return all;
    return all.filter((e) => !e.optedOut);
  }

  async setOptOut(id: string, optedOut: boolean): Promise<Employee> {
    const existing = this.employees.get(id);
    if (!existing) throw new Error(`Employee ${id} not found`);
    const updated: Employee = { ...existing, optedOut, updatedAt: new Date().toISOString() };
    this.employees.set(id, updated);
    return updated;
  }

  async findByBirthdayMonthDay(month: number, day: number): Promise<Employee[]> {
    return Array.from(this.employees.values()).filter((e) => {
      if (e.optedOut) return false;
      const [, m, d] = e.birthdate.split("-").map(Number);
      return m === month && d === day;
    });
  }

  async findByNameAndBirthdate(fullName: string, birthdate: string): Promise<Employee | null> {
    const normalized = fullName.trim().toLowerCase();
    for (const e of this.employees.values()) {
      if (e.fullName.trim().toLowerCase() === normalized && e.birthdate === birthdate) {
        return e;
      }
    }
    return null;
  }

  async delete(id: string): Promise<void> {
    this.employees.delete(id);
  }

  /** Test helper: clears all state between tests. */
  clear(): void {
    this.employees.clear();
    this.nextSeq = 1;
  }
}
