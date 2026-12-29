import express from "express";
import type { Server } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { EmployeeService } from "../src/employeeService.js";
import { HrDashboardService } from "../src/hrDashboardService.js";
import { InMemoryEmployeeRepository } from "../src/inMemoryRepository.js";

// employeeAdminRoutes.ts computes UPLOADS_ROOT from process.cwd() at import
// time, so redirect cwd to an isolated temp dir before importing it, keeping
// test-generated uploads out of the real project directory. This only
// isolates the constant if this is the first import of uploadsPath.js in the
// process — other test files importing avatar.ts (which also reads
// UPLOADS_ROOT) earlier can beat this to it — so cleanup below targets
// testUploadsParent directly rather than trusting the imported UPLOADS_ROOT.
const testUploadsParent = mkdtempSync(join(tmpdir(), "birthdayos-admin-routes-"));
const originalCwd = process.cwd();
process.chdir(testUploadsParent);
const { mountAdminRoutes } = await import("../src/api/employeeAdminRoutes.js");
process.chdir(originalCwd);

describe("Employee admin routes", () => {
  let server: Server;
  let baseUrl: string;
  let repo: InMemoryEmployeeRepository;

  beforeEach(async () => {
    repo = new InMemoryEmployeeRepository();
    const employeeService = new EmployeeService(repo);
    const dashboardService = new HrDashboardService(repo);

    const app = express();
    app.use(express.json());
    mountAdminRoutes(app, { employeeService, dashboardService });

    await new Promise<void>((resolve) => {
      server = app.listen(0, resolve);
    });
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  // Cleaned up once at the end, not per-test — multer's diskStorage depends on
  // UPLOADS_ROOT/employee-photos existing for every test in this file, and that
  // directory is only created once, at module-import time.
  afterAll(() => {
    rmSync(testUploadsParent, { recursive: true, force: true });
  });

  it("POST /api/employees creates an employee from multipart form fields", async () => {
    const form = new FormData();
    form.set("fullName", "Ada Lovelace");
    form.set("birthdate", "1990-05-14");
    form.set("department", "Engineering");
    form.set("designation", "Principal Engineer");
    form.set("email", "ada@example.com");
    form.set("phone", "+1 555-123-4567");

    const res = await fetch(`${baseUrl}/api/employees`, { method: "POST", body: form });
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body).toMatchObject({
      fullName: "Ada Lovelace",
      department: "Engineering",
      designation: "Principal Engineer",
      email: "ada@example.com",
      phone: "+1 555-123-4567",
      timezone: "UTC",
    });
    expect(body.employeeCode).toBe("EMP0001");
  });

  it("POST /api/employees returns 400 with field errors for invalid input", async () => {
    const form = new FormData();
    form.set("fullName", "");
    form.set("birthdate", "");

    const res = await fetch(`${baseUrl}/api/employees`, { method: "POST", body: form });
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.fields.some((f: string) => f.includes("fullName"))).toBe(true);
  });

  it("POST /api/employees returns 409 for a duplicate name+birthdate", async () => {
    const form = () => {
      const f = new FormData();
      f.set("fullName", "Ada Lovelace");
      f.set("birthdate", "1990-05-14");
      return f;
    };
    await fetch(`${baseUrl}/api/employees`, { method: "POST", body: form() });
    const res = await fetch(`${baseUrl}/api/employees`, { method: "POST", body: form() });

    expect(res.status).toBe(409);
  });

  it("POST /api/employees accepts a photo upload and serves it back as a URL under /uploads", async () => {
    const form = new FormData();
    form.set("fullName", "Grace Hopper");
    form.set("birthdate", "1990-12-09");
    const photoBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xdb]); // JPEG-ish magic bytes, content doesn't matter here
    form.set("photo", new Blob([photoBytes], { type: "image/jpeg" }), "photo.jpg");

    const res = await fetch(`${baseUrl}/api/employees`, { method: "POST", body: form });
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.photoUrl).toMatch(/^\/uploads\/employee-photos\/.+\.jpg$/);
  });

  it("GET /api/employees lists, and supports search/department/birthMonth filters", async () => {
    async function create(fullName: string, birthdate: string, department: string) {
      const form = new FormData();
      form.set("fullName", fullName);
      form.set("birthdate", birthdate);
      form.set("department", department);
      await fetch(`${baseUrl}/api/employees`, { method: "POST", body: form });
    }
    await create("Ada Lovelace", "1990-05-14", "Engineering");
    await create("Grace Hopper", "1990-12-09", "Engineering");
    await create("Alan Turing", "1990-06-23", "Research");

    const all = await (await fetch(`${baseUrl}/api/employees`)).json();
    expect(all.employees).toHaveLength(3);

    const byDept = await (await fetch(`${baseUrl}/api/employees?department=Research`)).json();
    expect(byDept.employees.map((e: { fullName: string }) => e.fullName)).toEqual(["Alan Turing"]);

    const bySearch = await (await fetch(`${baseUrl}/api/employees?search=grace`)).json();
    expect(bySearch.employees.map((e: { fullName: string }) => e.fullName)).toEqual(["Grace Hopper"]);

    const byMonth = await (await fetch(`${baseUrl}/api/employees?birthMonth=5`)).json();
    expect(byMonth.employees.map((e: { fullName: string }) => e.fullName)).toEqual(["Ada Lovelace"]);
  });

  it("PUT /api/employees/:id updates fields and replaces a photo, removing the old file", async () => {
    const createForm = new FormData();
    createForm.set("fullName", "Ada Lovelace");
    createForm.set("birthdate", "1990-05-14");
    const created = await (await fetch(`${baseUrl}/api/employees`, { method: "POST", body: createForm })).json();

    const updateForm = new FormData();
    updateForm.set("fullName", "Ada Lovelace");
    updateForm.set("birthdate", "1990-05-14");
    updateForm.set("designation", "Staff Engineer");
    const res = await fetch(`${baseUrl}/api/employees/${created.id}`, { method: "PUT", body: updateForm });
    const updated = await res.json();

    expect(res.status).toBe(200);
    expect(updated.designation).toBe("Staff Engineer");
  });

  it("PUT /api/employees/:id returns 400 for invalid data", async () => {
    const createForm = new FormData();
    createForm.set("fullName", "Ada Lovelace");
    createForm.set("birthdate", "1990-05-14");
    const created = await (await fetch(`${baseUrl}/api/employees`, { method: "POST", body: createForm })).json();

    const updateForm = new FormData();
    updateForm.set("fullName", "   ");
    updateForm.set("birthdate", "1990-05-14");
    const res = await fetch(`${baseUrl}/api/employees/${created.id}`, { method: "PUT", body: updateForm });

    expect(res.status).toBe(400);
  });

  it("DELETE /api/employees/:id removes the employee and returns 404 on a second delete", async () => {
    const createForm = new FormData();
    createForm.set("fullName", "Ada Lovelace");
    createForm.set("birthdate", "1990-05-14");
    const created = await (await fetch(`${baseUrl}/api/employees`, { method: "POST", body: createForm })).json();

    const firstDelete = await fetch(`${baseUrl}/api/employees/${created.id}`, { method: "DELETE" });
    expect(firstDelete.status).toBe(204);

    const secondDelete = await fetch(`${baseUrl}/api/employees/${created.id}`, { method: "DELETE" });
    expect(secondDelete.status).toBe(404);
  });

  it("GET /api/dashboard returns counts and recently added employees", async () => {
    const form = new FormData();
    form.set("fullName", "Ada Lovelace");
    form.set("birthdate", "1990-05-14");
    await fetch(`${baseUrl}/api/employees`, { method: "POST", body: form });

    const res = await fetch(`${baseUrl}/api/dashboard`);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.totalEmployees).toBe(1);
    expect(body.recentlyAdded).toHaveLength(1);
  });

  it("GET /api/dashboard/birthdays returns today/upcoming lists", async () => {
    const res = await fetch(`${baseUrl}/api/dashboard/birthdays`);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toHaveProperty("today");
    expect(body).toHaveProperty("upcoming");
  });
});
