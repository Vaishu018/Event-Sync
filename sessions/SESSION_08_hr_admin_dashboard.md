# Session 8: HR Admin Dashboard

**Depends on:** Session 1 (employee data layer), Session 5 (Express API server this mounts onto)
**Requested by:** user, as an addition to the existing 7-session plan (not from the original PRD)

## Goal

Give HR a full employee-management admin area — dashboard stats, birthday call-outs, and a searchable/sortable/filterable CRUD table with photo upload — as a React + Tailwind single-page app, alongside (not replacing) Session 5's existing approve/skip/regenerate digest UI.

## Context

The user's original spec called for React, Tailwind, Node/Express, and MongoDB. Two architecture decisions were made explicit with the user before building:

1. **Database**: kept Postgres/Prisma — BirthdayOS's employee data (and everything downstream: scheduler, digest, delivery) already lives there, migrated and tested against a live database across Sessions 1–7. Introducing MongoDB would have meant either a large rewrite of already-working code, or a second, unsynced "employees" data store. The user deferred to this recommendation.
2. **UI placement**: a new, separate React admin area, not a replacement for `public/digest.html`. Both read/write the same employee data through the same Express server.

## Tasks

- [x] Extend the `Employee` schema: `employeeCode` (derived, human-facing "EMP0007" id), `designation`, `email`, `phone`; default `timezone` to `"UTC"` so the new dashboard doesn't need to ask for one
- [x] Add a hard-delete path (`EmployeeRepository.delete`) — distinct from the existing reversible opt-out
- [x] Add email/phone format validation (optional fields; only validated when non-empty)
- [x] Add `daysUntilNextBirthday` / `formatBirthdayDisplay` to `birthdayDetection.ts`, reusing the existing Feb 29 policy
- [x] Build `HrDashboardService`: total employees, today's birthdays, upcoming (next 7 days, excluding today), 5 most-recently-added
- [x] Build the admin REST API (`src/api/employeeAdminRoutes.ts`): list (search/department/birth-month filter, sortable), get one, create, update, delete, dashboard stats, dashboard birthday lists — mounted onto the existing Express server from Session 5
- [x] Photo upload via multer (disk storage, image-mimetype-only, 2MB server-side backstop) with old-file cleanup on replace/delete
- [x] Build the React + Tailwind admin app (`admin/`): dashboard (stat cards + today/upcoming lists + recently added), searchable/sortable/filterable employee table, add/edit modal with client-side photo compression + preview + validation, view-detail modal, two-step delete confirmation, toast notifications, loading/empty states
- [x] Wire the admin app's production build to be served by the existing Express server at `/admin`; dev-time Vite proxy to the same server for `/api` and `/uploads`
- [x] Tests: schema/validation/service changes, dashboard stats, full CRUD + filtering via real HTTP (including a real multipart photo upload)

## Acceptance Criteria

- [x] Dashboard shows total employees, today's birthdays, upcoming (7-day) count, and recently added — verified against real data via direct HTTP calls
- [x] Full employee CRUD works via the API: create (with photo), update (including photo replacement + old-file cleanup), delete (with photo cleanup), get one — verified end-to-end via a real request sequence against the live Postgres-backed server, not just unit tests
- [x] Table search/department-filter/birth-month-filter/sort all work — verified via real HTTP queries
- [x] Confirmation required before delete (no single-click delete)
- [x] Form validation rejects missing name/DOB and malformed email/phone
- [x] Loading and empty states render distinctly from the populated state
- [x] Existing digest UI (`public/digest.html`) and its tests are untouched and still pass

## Implementation Notes

- **Schema**: `employeeCode` is never stored — it's derived from a new `employeeSeq` autoincrement column (`EMP${seq.padStart(4,'0')}`) in both `PrismaEmployeeRepository.toDomain` and `InMemoryEmployeeRepository` (which keeps its own in-process counter). This avoids a separate "generate and check for collisions" step; Postgres's sequence guarantees uniqueness for free.
- `EmployeeService.createEmployee` now defaults `timezone` to `"UTC"` when omitted — but only there, not in `importFromCsv`, which still requires an explicit timezone per row exactly as before. This is what lets the new admin dashboard's simpler form (no timezone field, matching the user's exact field list) coexist with the existing CSV bulk-import path without changing its validation behavior.
- **Delete is a hard delete**, distinct from the existing `setOptOut` (reversible, used by the scheduler to permanently-but-reversibly exclude someone). Historical `DailyRunRecord`/`PosterApproval`/`DeliveryRecord` rows aren't cleaned up or cascaded — there's no FK relation to them (they just store `employeeId` as a plain string), so they remain as an audit trail referencing a since-deleted employee, consistent with how the rest of the project already treats those tables.
- **Filtering/sorting is server-side** (`src/api/employeeAdminRoutes.ts`'s `filterEmployees`/`sortEmployees`), driven by query params (`search`, `department`, `birthMonth`, `sortBy`, `sortDir`). The React app fetches the full unfiltered list once (for the department dropdown's options) and separately fetches the filtered/sorted list for the table — two requests, not because the data volume needs it, but to avoid duplicating the filter/sort logic in JS on the client when the server-side version is already written and tested.
- **Photo uploads**: the React form compresses/resizes to a JPEG blob client-side (canvas, ≤360px, same approach as the earlier standalone Employee Directory tool) before uploading, so multer's server-side 2MB limit is a backstop, not the primary size control. Files are named by UUID under `uploads/employee-photos/` and served statically; replacing or deleting an employee's photo removes the old file from disk (best-effort — a missing file doesn't fail the request).
- **`mountAdminRoutes(app, deps)`** takes an existing Express app rather than building its own — `src/api/startServer.ts` calls `createApp(...)` (Session 5's digest API) and then `mountAdminRoutes(app, ...)` on the same instance, so one process/port serves the digest UI, the digest API, the admin API, and the admin app's static build together.
- **Tailwind v4 pitfall, found and fixed while verifying the build**: nesting `@theme { ... }` inside `@media (prefers-color-scheme: dark) { ... }` does not scope those tokens to the media query — Tailwind flattens repeated `@theme` declarations, so the dark values silently clobbered the light ones as the unconditional default. Confirmed by inspecting the actual compiled CSS output (`--color-bg` appeared only once, as the dark value, with no light default anywhere). Fixed by defining the tokens once in `@theme` (light/default) and overriding the same custom properties in a plain `@media (prefers-color-scheme: dark) { :root { ... } }` block outside of `@theme` — that composes correctly via the normal CSS cascade.
- **Verified for real, end-to-end**, not just via unit tests: ran the actual production build (`admin/npm run build`) served by the real Express server against the live Postgres database, then drove the exact same HTTP calls the React app itself makes — create-with-photo, photo retrieval, department/search/birth-month filtering, update, view, delete-with-photo-cleanup, and dashboard-stat changes — confirming the whole stack works together, not only its individual pieces.
- No browser tooling is available in this environment, so the actual rendered UI (spacing, animations, responsive behavior at real breakpoints) was not visually inspected — every `.jsx` module was confirmed to transform without syntax errors via Vite, and all data-flow was verified via real HTTP, but the visual result is worth a direct look before treating this as fully done.

## Explicitly Out of Scope

- Automatic birthday poster generation and reminder notifications from within this dashboard — BirthdayOS already has both (Sessions 2–3 render posters, Session 6 delivers them); this session did not wire the admin dashboard into that pipeline (e.g. a "send poster now" button), since it wasn't asked for explicitly and would need its own design pass (which channel? which template? does it bypass Session 5's approval step?).
- MongoDB, or any second data store for employees (see the architecture decision above).
- Authentication/authorization for the admin area — it's mounted at `/admin` with no access control, matching the existing digest UI's security posture (also unauthenticated).
