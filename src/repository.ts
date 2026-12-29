import { Employee, EmployeeUpdateInput, NewEmployeeInput } from "./types.js";

export interface EmployeeRepository {
  create(input: NewEmployeeInput): Promise<Employee>;
  update(id: string, input: EmployeeUpdateInput): Promise<Employee>;
  findById(id: string): Promise<Employee | null>;
  /** Excludes opted-out employees by default. */
  list(options?: { includeOptedOut?: boolean }): Promise<Employee[]>;
  setOptOut(id: string, optedOut: boolean): Promise<Employee>;
  /**
   * Employees whose birthdate (month/day) falls on the given month/day,
   * excluding opted-out employees. Timezone-aware matching happens in
   * the scheduler (Session 4); this is a plain calendar lookup.
   */
  findByBirthdayMonthDay(month: number, day: number): Promise<Employee[]>;
  /**
   * Looks up an existing employee by full name + birthdate (case-insensitive
   * on name), used to detect duplicate records before creating a new one.
   * Checks across opted-out employees too, since an opted-out record still
   * represents a real person who shouldn't be re-added.
   */
  findByNameAndBirthdate(fullName: string, birthdate: string): Promise<Employee | null>;
  /** Permanently removes an employee record — distinct from opt-out, which is reversible. */
  delete(id: string): Promise<void>;
}
