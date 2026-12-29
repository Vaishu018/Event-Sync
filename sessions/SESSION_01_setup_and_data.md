# Session 1: Project Setup & Data Layer

**Depends on:** none
**PRD sections:** §7.1 Data Management, §8 Non-Functional Requirements

## Goal

Stand up the project skeleton and the employee data layer: schema, validation, opt-out handling, and fallback avatar logic. By the end of this session, employee records can be created, imported, and queried, with all validation rules enforced.

## Context

BirthdayOS has no code yet — this is the first session. Nothing downstream (template engine, scheduler, digest) can be built without a working data layer, since every other component reads employee records from it.

## Tasks

- [x] Initialize Node.js + TypeScript project (package.json, tsconfig, lint/format config)
- [x] Set up Postgres connection and migration tooling (e.g., Prisma or Knex)
- [x] Define `employees` schema: `id`, `full_name`, `birthdate`, `photo_url` (nullable), `department` (nullable), `timezone`, `opted_out` (boolean, default false), `created_at`, `updated_at`
- [x] Implement validation on create/import: required fields present (`full_name`, `birthdate`, `timezone`), `birthdate` is a valid calendar date, no duplicate employee IDs
- [x] Implement opt-out: a method/endpoint to set `opted_out = true|false`, and ensure every downstream query excludes opted-out employees by default
- [x] Implement fallback avatar generation: when `photo_url` is null, generate an initials-based or generic avatar (store as a file/data URI so the template engine never needs a null check)
- [x] Bulk import path (CSV or JSON) with per-row validation errors reported (not just failing the whole batch)
- [x] Unit tests for validation rules, opt-out filtering, and fallback avatar generation

## Acceptance Criteria

- [x] Can create, update, and bulk-import employee records with validation errors surfaced clearly
- [x] Opted-out employees are excluded from a "get today's eligible employees" query
- [x] An employee with no photo still has a usable avatar image (no null/broken image ever reaches the template engine)
- [x] All rules covered by automated tests (39 passing)

## Implementation Notes

- Architecture: `EmployeeRepository` interface with two implementations — `InMemoryEmployeeRepository`
  (used by all unit tests, no DB required) and `PrismaEmployeeRepository` (production, Postgres via Prisma).
  This lets business logic in `EmployeeService` be fully unit-tested without a live database connection.
  Verified for real against a live Postgres instance in Session 7 (temporary local container).
- Bulk import is CSV-based (`csv-parse`), columns: `fullName, birthdate, timezone, photoUrl, department`.
  Duplicate detection checks both within the current batch and against employees already persisted
  (`findByNameAndBirthdate`) — true duplicate *IDs* can't occur since IDs are server-generated UUIDs.
- Fallback avatars are deterministic initials-based SVGs encoded as `data:` URIs — no external image
  library needed until Session 3 rasterizes final posters.
- To run against a real Postgres instance: copy `.env.example` to `.env`, set `DATABASE_URL`, then
  `npm run prisma:migrate` (or, in production, `npx prisma migrate deploy` against the committed
  migration from Session 7).
- **Re-audited when asked to verify this session was actually complete**: `EmployeeService` had
  `createEmployee` (validated) but no `updateEmployee` at all — `EmployeeRepository.update()` existed and
  accepted any input, including a malformed birthdate or invalid timezone, with zero validation. That
  directly contradicted this session's own acceptance criterion ("can create, **update**, and bulk-import
  ... with validation errors surfaced clearly"). Fixed by adding `validateEmployeeUpdateInput` (validates
  only fields actually present in a partial update, unlike `validateEmployeeInput` which requires
  fullName/birthdate/timezone unconditionally) and a validated `EmployeeService.updateEmployee`. 12 new
  tests cover it, including confirming a rejected update doesn't get persisted.

## Explicitly Out of Scope

- Template rendering (Session 2)
- Scheduling/birthday-date matching logic beyond simple queries (Session 4)
- Any HRIS integration — this session assumes manual CSV/JSON import only

## Open Questions (from PRD §9)

- What is the actual source of employee records long-term (HRIS integration vs. manual import)? This session builds manual import only; an HRIS adapter can be added later without changing the schema.
