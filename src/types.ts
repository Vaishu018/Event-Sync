export interface Employee {
  id: string;
  /** Derived, human-facing identifier like "EMP0007" — read-only, never set directly. */
  employeeCode: string;
  fullName: string;
  /** ISO date string, YYYY-MM-DD (no time component — birthdate is a calendar date). */
  birthdate: string;
  timezone: string;
  photoUrl: string | null;
  department: string | null;
  designation: string | null;
  email: string | null;
  phone: string | null;
  optedOut: boolean;
  /** Override of which poster template to render this employee onto; null means "use the library default". */
  posterTemplateId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NewEmployeeInput {
  fullName: string;
  birthdate: string;
  /** Optional — defaults to "UTC" in EmployeeService.createEmployee for callers (e.g. the HR admin UI) that don't ask for it. */
  timezone?: string;
  photoUrl?: string | null;
  department?: string | null;
  designation?: string | null;
  email?: string | null;
  phone?: string | null;
  posterTemplateId?: string | null;
}

export interface EmployeeUpdateInput {
  fullName?: string;
  birthdate?: string;
  timezone?: string;
  photoUrl?: string | null;
  department?: string | null;
  designation?: string | null;
  email?: string | null;
  phone?: string | null;
  posterTemplateId?: string | null;
}

export interface ImportRowError {
  row: number;
  input: unknown;
  errors: string[];
}

export interface ImportResult {
  created: Employee[];
  failed: ImportRowError[];
}
