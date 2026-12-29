# Session 3: Poster Rendering Pipeline

**Depends on:** Session 2 (template engine)
**PRD sections:** §7.3 Scheduler & Generation (rendering/storage portion), §8 Non-Functional Requirements (isolation, auditability)

## Goal

Convert rendered HTML (from Session 2) into a stored PNG/JPG poster file per employee, with per-employee isolation (one failure doesn't block others) and dated, auditable storage.

## Context

This is the bridge between "personalized HTML" and "an image HR can review and send." It must be robust to individual failures since it will run unattended as part of the daily job in Session 4.

## Tasks

- [x] Integrate a headless-browser renderer (Playwright) to screenshot rendered HTML at a fixed poster resolution/aspect ratio
- [x] Implement `renderPosterForEmployee(employeeId, date) -> { filePath, status }` that wraps Session 2's HTML output and rasterizes it to PNG (or JPG)
- [x] Wrap each render in isolated error handling: a failure for one employee is logged and reported but does not throw/abort a batch run
- [x] Implement dated object storage layout, e.g. `/posters/{YYYY-MM-DD}/{employeeId}.png`, plus a metadata record (employee, date, status, generated_at) for auditability
- [x] Add a batch entrypoint `renderPostersForDate(date, employeeIds[])` that renders all given employees and returns a per-employee success/failure report
- [x] Tests: successful render, a forced rendering failure (e.g., corrupt HTML) confirming isolation, and correct file path/naming

## Acceptance Criteria

- [x] Rendering 50+ employees in one batch completes even if one intentionally-broken record fails
- [x] Every generated poster is retrievable by date + employee ID from storage
- [x] A failure report is produced per batch listing which employees succeeded/failed and why

## Implementation Notes

- `src/htmlRasterizer.ts` — `PlaywrightRasterizer` wraps a single lazily-launched Chromium instance
  (`chromium.launch()`), reusing it across renders by opening one `page` per render rather than one
  browser per render. This keeps a 50+ employee batch fast. `HtmlRasterizer` is an interface so tests
  can substitute a fake instead of paying for a real browser launch on every unit test.
- `src/posterRenderer.ts` — `PosterRenderer` is constructed with an `EmployeeRepository` (Session 1)
  and an `HtmlRasterizer`, matching the `EmployeeService` dependency-injection pattern. `renderForEmployee`
  wraps the whole pipeline (repo lookup → Session 2's `renderPosterHtml` → rasterize → write to disk) in a
  try/catch that always resolves to a `RenderResult`, never throws — that's what gives batch isolation.
  `renderForDate` loops over employee IDs sequentially, collects every result, and writes a manifest.
- `src/posterStorage.ts` / `src/renderTypes.ts` — storage layout is `posters/{date}/{employeeId}.png` for
  the image, `posters/{date}/{employeeId}.json` for the per-employee audit record (status, error,
  generatedAt), and `posters/{date}/manifest.json` for the batch-level report. `posters/` is gitignored
  (regenerable output), unlike Session 2's small HTML previews which were committed.
- Tests (`tests/posterRenderer.test.ts`) use a `FakeRasterizer` that can be told to throw when the HTML
  contains a given marker string, giving a deterministic, fast way to force exactly one employee's render
  to fail in an otherwise-successful 60-employee batch — proving isolation without needing a real corrupt
  HTML input (Session 2's Handlebars escaping makes truly malformed HTML from employee data impossible).
- `tests/htmlRasterizer.test.ts` additionally exercises the *real* Playwright/Chromium pipeline (checks
  actual PNG magic bytes) so the isolation tests aren't the only coverage of the real rasterizer.
- `npm run preview:render` (`src/previewRender.ts`) renders 3 real sample employees plus one
  intentionally-nonexistent employee ID through the full real pipeline into `posters/`, to prove the
  end-to-end path with real Chromium output. Used this to visually confirm the Session 2 template design
  for the first time (browser tooling wasn't available last session) — both the real-photo and
  fallback-avatar posters render correctly.
- **Path-traversal fix (found during a later bug audit, undocumented here until now)**: `posterImagePath`/
  `posterMetadataPath`/`ensureDateDir`/`manifestPath` originally interpolated `date` and `employeeId`
  directly into filesystem paths via `path.join`, which collapses `..` segments rather than confining them
  to `outputDir`. A value like `../../../evil` for either parameter — reachable even for a *nonexistent*
  employee, since the "not found" failure path still writes a metadata file — could write outside
  `posters/` entirely. Fixed with a path-segment allowlist (`assertSafePathSegment` in
  `posterStorage.ts`), and `renderForEmployee`'s metadata/manifest writes were moved into their own
  try/catch so a rejected segment degrades to a logged warning instead of an uncaught throw, preserving
  the "never throws" isolation guarantee. 2 regression tests confirm both vectors are rejected.
- **Concurrency (added in Session 7, undocumented here until now)**: `renderForDate` gained an optional
  `{ concurrency }` parameter (default 1, fully backward-compatible) so a large single-day birthday
  cluster renders in parallel batches rather than one browser page at a time — see Session 7's
  Implementation Notes for the load test that motivated this and the real (sub-linear, ~1.7x not ~20x)
  speedup measured against actual Chromium.

## Explicitly Out of Scope

- Deciding *which* employees to render (that's birthday detection — Session 4)
- HR review/approval of the rendered posters (Session 5)
