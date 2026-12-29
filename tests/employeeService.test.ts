import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it } from "vitest";
import { DuplicateEmployeeError, EmployeeService, ValidationError } from "../src/employeeService.js";
import { InMemoryEmployeeRepository } from "../src/inMemoryRepository.js";

describe("EmployeeService", () => {
  let repo: InMemoryEmployeeRepository;
  let service: EmployeeService;

  beforeEach(() => {
    repo = new InMemoryEmployeeRepository();
    service = new EmployeeService(repo);
  });

  describe("createEmployee", () => {
    it("creates a valid employee", async () => {
      const employee = await service.createEmployee({
        fullName: "Ada Lovelace",
        birthdate: "1990-05-14",
        timezone: "Europe/London",
      });
      expect(employee.id).toBeTruthy();
      expect(employee.optedOut).toBe(false);
    });

    it("rejects invalid input with a ValidationError", async () => {
      await expect(
        service.createEmployee({ fullName: "", birthdate: "bad", timezone: "" })
      ).rejects.toThrow(ValidationError);
    });

    it("defaults timezone to UTC when omitted, e.g. from the HR admin dashboard", async () => {
      const employee = await service.createEmployee({ fullName: "Ada Lovelace", birthdate: "1990-05-14" });
      expect(employee.timezone).toBe("UTC");
    });

    it("assigns a sequential, human-facing employeeCode", async () => {
      const first = await service.createEmployee({ fullName: "Ada Lovelace", birthdate: "1990-05-14", timezone: "UTC" });
      const second = await service.createEmployee({ fullName: "Grace Hopper", birthdate: "1990-05-15", timezone: "UTC" });
      expect(first.employeeCode).toBe("EMP0001");
      expect(second.employeeCode).toBe("EMP0002");
    });

    it("rejects a duplicate employee (same fullName + birthdate) already in the system", async () => {
      await service.createEmployee({
        fullName: "Ada Lovelace",
        birthdate: "1990-05-14",
        timezone: "UTC",
      });

      await expect(
        service.createEmployee({
          fullName: "ada lovelace", // case-insensitive match
          birthdate: "1990-05-14",
          timezone: "Europe/London",
        })
      ).rejects.toThrow(DuplicateEmployeeError);
    });

    it("allows two different people who happen to share a birthdate", async () => {
      await service.createEmployee({ fullName: "Ada Lovelace", birthdate: "1990-05-14", timezone: "UTC" });
      const b = await service.createEmployee({
        fullName: "Grace Hopper",
        birthdate: "1990-05-14",
        timezone: "UTC",
      });
      expect(b.fullName).toBe("Grace Hopper");
    });
  });

  describe("updateEmployee", () => {
    it("applies a valid partial update", async () => {
      const employee = await service.createEmployee({ fullName: "Ada Lovelace", birthdate: "1990-05-14", timezone: "UTC" });

      const updated = await service.updateEmployee(employee.id, { department: "Engineering" });

      expect(updated.department).toBe("Engineering");
      expect(updated.fullName).toBe("Ada Lovelace"); // untouched fields preserved
    });

    it("rejects an update with an invalid birthdate", async () => {
      const employee = await service.createEmployee({ fullName: "Ada Lovelace", birthdate: "1990-05-14", timezone: "UTC" });

      await expect(service.updateEmployee(employee.id, { birthdate: "2020-02-30" })).rejects.toThrow(ValidationError);
    });

    it("rejects an update with an invalid timezone", async () => {
      const employee = await service.createEmployee({ fullName: "Ada Lovelace", birthdate: "1990-05-14", timezone: "UTC" });

      await expect(service.updateEmployee(employee.id, { timezone: "Nowhere/Land" })).rejects.toThrow(ValidationError);
    });

    it("rejects clearing fullName to an empty string", async () => {
      const employee = await service.createEmployee({ fullName: "Ada Lovelace", birthdate: "1990-05-14", timezone: "UTC" });

      await expect(service.updateEmployee(employee.id, { fullName: "   " })).rejects.toThrow(ValidationError);
    });

    it("does not persist the invalid update after rejecting it", async () => {
      const employee = await service.createEmployee({ fullName: "Ada Lovelace", birthdate: "1990-05-14", timezone: "UTC" });

      await expect(service.updateEmployee(employee.id, { timezone: "Nowhere/Land" })).rejects.toThrow(ValidationError);

      const stillValid = await repo.findById(employee.id);
      expect(stillValid?.timezone).toBe("UTC");
    });
  });

  describe("opt-out", () => {
    it("excludes opted-out employees from listEligible", async () => {
      const a = await service.createEmployee({
        fullName: "Ada Lovelace",
        birthdate: "1990-05-14",
        timezone: "UTC",
      });
      await service.createEmployee({
        fullName: "Grace Hopper",
        birthdate: "1990-05-14",
        timezone: "UTC",
      });

      await service.setOptOut(a.id, true);

      const eligible = await service.listEligible();
      expect(eligible.map((e) => e.fullName)).toEqual(["Grace Hopper"]);
    });

    it("excludes opted-out employees from birthday lookups", async () => {
      const a = await service.createEmployee({
        fullName: "Ada Lovelace",
        birthdate: "1990-05-14",
        timezone: "UTC",
      });
      await service.setOptOut(a.id, true);

      const results = await service.getEmployeesWithBirthdayOn(5, 14);
      expect(results).toEqual([]);
    });

    it("re-includes an employee after opting back in", async () => {
      const a = await service.createEmployee({
        fullName: "Ada Lovelace",
        birthdate: "1990-05-14",
        timezone: "UTC",
      });
      await service.setOptOut(a.id, true);
      await service.setOptOut(a.id, false);

      const eligible = await service.listEligible();
      expect(eligible.map((e) => e.id)).toContain(a.id);
    });
  });

  describe("getEmployeesWithBirthdayOn", () => {
    it("matches only employees with the given month/day", async () => {
      await service.createEmployee({ fullName: "Ada", birthdate: "1990-05-14", timezone: "UTC" });
      await service.createEmployee({ fullName: "Grace", birthdate: "1985-05-14", timezone: "UTC" });
      await service.createEmployee({ fullName: "Alan", birthdate: "1990-06-23", timezone: "UTC" });

      const results = await service.getEmployeesWithBirthdayOn(5, 14);
      expect(results.map((e) => e.fullName).sort()).toEqual(["Ada", "Grace"]);
    });
  });

  describe("importFromCsv", () => {
    it("imports valid rows and reports invalid ones without aborting the batch", async () => {
      const csv = [
        "fullName,birthdate,timezone,photoUrl,department",
        "Ada Lovelace,1990-05-14,Europe/London,,Engineering",
        "Bad Row,not-a-date,UTC,,",
        "Grace Hopper,1985-12-09,America/New_York,,",
      ].join("\n");

      const result = await service.importFromCsv(csv);

      expect(result.created).toHaveLength(2);
      expect(result.created.map((e) => e.fullName).sort()).toEqual(["Ada Lovelace", "Grace Hopper"]);
      expect(result.failed).toHaveLength(1);
      expect(result.failed[0]?.row).toBe(2);
      expect(result.failed[0]?.errors.some((e) => e.includes("calendar date"))).toBe(true);
    });

    it("flags duplicate rows within the same import batch", async () => {
      const csv = [
        "fullName,birthdate,timezone",
        "Ada Lovelace,1990-05-14,UTC",
        "Ada Lovelace,1990-05-14,UTC",
      ].join("\n");

      const result = await service.importFromCsv(csv);

      expect(result.created).toHaveLength(1);
      expect(result.failed).toHaveLength(1);
      expect(result.failed[0]?.errors.some((e) => e.includes("duplicate"))).toBe(true);
    });

    it("treats missing optional fields as null rather than failing", async () => {
      const csv = ["fullName,birthdate,timezone", "Ada Lovelace,1990-05-14,UTC"].join("\n");
      const result = await service.importFromCsv(csv);
      expect(result.created[0]?.photoUrl).toBeNull();
      expect(result.created[0]?.department).toBeNull();
    });

    it("flags rows that duplicate an employee already in the system (not just within the batch)", async () => {
      await service.createEmployee({
        fullName: "Ada Lovelace",
        birthdate: "1990-05-14",
        timezone: "UTC",
      });

      const csv = [
        "fullName,birthdate,timezone",
        "Ada Lovelace,1990-05-14,UTC",
        "Grace Hopper,1985-12-09,America/New_York",
      ].join("\n");

      const result = await service.importFromCsv(csv);

      expect(result.created).toHaveLength(1);
      expect(result.created[0]?.fullName).toBe("Grace Hopper");
      expect(result.failed).toHaveLength(1);
      expect(result.failed[0]?.errors.some((e) => e.includes("already exists"))).toBe(true);
    });

    it("re-importing the same CSV twice does not create duplicates the second time", async () => {
      const csv = ["fullName,birthdate,timezone", "Ada Lovelace,1990-05-14,UTC"].join("\n");

      const first = await service.importFromCsv(csv);
      expect(first.created).toHaveLength(1);

      const second = await service.importFromCsv(csv);
      expect(second.created).toHaveLength(0);
      expect(second.failed).toHaveLength(1);

      const all = await service.listEligible();
      expect(all).toHaveLength(1);
    });

    it("maps email and WhatsApp/phone columns, and defaults timezone when omitted", async () => {
      const csv = [
        "Name,Department,Email,WhatsApp Number,Date of Birth",
        "Ada Lovelace,Engineering,ada@example.com,+1 555-123-4567,1990-05-14",
      ].join("\n");

      const result = await service.importFromCsv(csv);

      expect(result.failed).toHaveLength(0);
      expect(result.created[0]).toMatchObject({
        fullName: "Ada Lovelace",
        department: "Engineering",
        email: "ada@example.com",
        phone: "+1 555-123-4567",
        timezone: "UTC",
      });
    });
  });

  describe("importFromXlsx", () => {
    async function buildWorkbook(headers: string[], rows: string[][]): Promise<Buffer> {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet("Employees");
      sheet.addRow(headers);
      for (const row of rows) sheet.addRow(row);
      return Buffer.from(await workbook.xlsx.writeBuffer());
    }

    it("imports employees from an .xlsx workbook using human-friendly headers", async () => {
      const buffer = await buildWorkbook(
        ["Name", "Department", "Email", "WhatsApp Number", "Date of Birth"],
        [["Ada Lovelace", "Engineering", "ada@example.com", "+1 555-123-4567", "1990-05-14"]]
      );

      const result = await service.importFromXlsx(buffer);

      expect(result.failed).toHaveLength(0);
      expect(result.created).toHaveLength(1);
      expect(result.created[0]).toMatchObject({
        fullName: "Ada Lovelace",
        department: "Engineering",
        email: "ada@example.com",
        phone: "+1 555-123-4567",
        birthdate: "1990-05-14",
        timezone: "UTC",
      });
    });

    it("reports an invalid row without aborting the rest of the sheet", async () => {
      const buffer = await buildWorkbook(
        ["Name", "Date of Birth"],
        [
          ["Ada Lovelace", "1990-05-14"],
          ["Bad Row", "not-a-date"],
        ]
      );

      const result = await service.importFromXlsx(buffer);

      expect(result.created).toHaveLength(1);
      expect(result.failed).toHaveLength(1);
      expect(result.failed[0]?.errors.some((e) => e.includes("calendar date"))).toBe(true);
    });
  });

  describe("deleteEmployee / listAll / findById", () => {
    it("permanently removes an employee, distinct from opt-out", async () => {
      const employee = await service.createEmployee({ fullName: "Ada Lovelace", birthdate: "1990-05-14", timezone: "UTC" });

      await service.deleteEmployee(employee.id);

      expect(await service.findById(employee.id)).toBeNull();
    });

    it("listAll includes opted-out employees, unlike listEligible", async () => {
      const employee = await service.createEmployee({ fullName: "Ada Lovelace", birthdate: "1990-05-14", timezone: "UTC" });
      await service.setOptOut(employee.id, true);

      expect(await service.listEligible()).toEqual([]);
      const all = await service.listAll();
      expect(all.map((e) => e.id)).toEqual([employee.id]);
    });

    it("findById returns null for a nonexistent employee", async () => {
      expect(await service.findById("nonexistent-id")).toBeNull();
    });
  });
});
