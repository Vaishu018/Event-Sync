# Session 2: Template Engine & Fallback Avatars

**Depends on:** Session 1 (employee data layer)
**PRD sections:** §7.2 Template Engine

## Goal

Build the master HTML/CSS template and a rendering-data engine that substitutes employee-specific placeholders into it, producing a fully personalized HTML document per employee — ready to be rasterized into an image in Session 3.

## Context

v1 uses a single master template (multiple templates are explicitly out of scope, per PRD §5). The engine takes an employee record from Session 1 and produces final HTML with all placeholders resolved, including graceful handling of optional fields.

## Tasks

- [x] Design the master HTML/CSS template (single design for v1) with placeholders: `{{EmployeeName}}`, `{{PhotoPlaceholder}}`, `{{Department}}`, etc.
- [x] Implement a placeholder substitution engine (simple string templating is sufficient — e.g., Handlebars/Mustache — no need for a custom parser)
- [x] Handle optional fields gracefully: e.g., omit the department line entirely if `department` is null, rather than rendering `undefined` or an empty placeholder
- [x] Wire in fallback avatars from Session 1 so `{{PhotoPlaceholder}}` always resolves to a valid image
- [x] Add a preview/debug endpoint or script that renders a given employee ID's HTML to a file for visual inspection
- [x] Unit tests: placeholder substitution with full data, with missing optional fields, and with a fallback avatar

## Acceptance Criteria

- [x] Given any valid employee record (with or without photo/department), the engine produces valid, complete HTML with no leftover `{{...}}` placeholders or null values
- [x] Visual preview of at least 3 sample employees (with photo, without photo, with/without department) looks correct — verified structurally at the time (see note below); **actually confirmed visually in Session 3**, once a real rasterizer existed: both the real-photo and fallback-avatar posters render correctly (screenshots inspected directly).

## Implementation Notes

- Master template: `templates/poster.html` — a self-contained 1080x1080 HTML/CSS poster (gradient
  background, circular photo frame, name, optional department line). No external fonts/CDNs, so it
  renders identically offline — important since Session 3's headless-browser rasterizer won't have
  network access guaranteed.
- Templating engine: Handlebars (`src/templateEngine.ts`). `buildPosterContext()` maps an employee
  record onto the PRD's placeholder names (`EmployeeName`, `PhotoPlaceholder`, `Department`) and wires
  in Session 1's `resolvePhoto()` fallback-avatar logic. `Department` is omitted from the context object
  entirely (not set to `null`/`""`) when absent, so `{{#if Department}}` in the template cleanly skips
  the whole department `<div>` rather than rendering it empty.
- Handlebars' default `{{ }}` output is HTML-escaped, which is intentional: employee-controlled fields
  (name, department) can't inject markup into the poster. Verified via a dedicated XSS test.
- One subtlety worth recording: Handlebars escapes `=` to `&#x3D;` by default, so a base64 data-URI's
  `==` padding shows up HTML-entity-encoded in the rendered `src="..."` attribute. This is correct —
  browsers decode entities inside attribute values per the HTML5 parsing spec — and was verified by
  manually decoding the entities and confirming the base64 payload still resolves to a valid SVG.
- Preview script: `npm run preview` (`src/previewPoster.ts`, run via `tsx`) generates all 4 combinations
  of photo/fallback-avatar × department/no-department into `preview/*.html`, using fixed synthetic sample
  employees (Ada Lovelace, Alan Turing, etc.) — good for eyeballing the *design*, but not tied to real data.
- **Re-audited when asked to verify this session was actually complete**: the task explicitly asked for a
  preview tool that renders "a given employee ID's HTML to a file" — but `previewPoster.ts` only ever
  rendered the 4 hardcoded samples, with no way to look up a real employee from Session 1's data layer.
  Added `src/cli/previewEmployee.ts` (`npm run preview:employee -- <employeeId>`), which looks up a real
  employee via `PrismaEmployeeRepository` and renders their actual poster to `preview/<employeeId>.html`.
  Verified end-to-end against a real, temporary local Postgres instance (created a real employee, ran the
  CLI against their real ID, confirmed the output HTML, and confirmed a nonexistent ID fails cleanly with
  exit code 1) rather than only unit-testing its argument parsing.

## Explicitly Out of Scope

- Rasterizing HTML to PNG/JPG (Session 3)
- Multiple templates/themes (deferred post-v1 per PRD §10)
- Localization/multi-language templates (deferred post-v1)
