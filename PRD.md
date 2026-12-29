# Product Requirements Document: BirthdayOS

**Version:** 1.0
**Status:** Draft
**Owner:** [TBD]
**Last Updated:** 2026-07-21

---

## 1. Overview

BirthdayOS is an automated employee recognition system that eliminates manual birthday poster creation and ensures consistent, on-time birthday celebrations across an organization — from 50 to 5,000+ employees. It replaces the ad-hoc, manual process (someone on HR/People Ops opening a design tool, dropping in a photo, and remembering to post it) with a daily automated pipeline: detect today's birthdays, generate personalized posters from a template, route them to HR for a quick approval, and deliver them through the company's existing communication channels.

## 2. Problem Statement

As companies scale past a few dozen employees, manually tracking and celebrating birthdays becomes unreliable:

- HR/People Ops must remember dates, manually design a poster (Canva, PowerPoint, etc.), and post it — a recurring, low-value, easy-to-forget task.
- Birthdays get missed, celebrated late, or celebrated inconsistently (some employees get a nice poster, others get a plain message or nothing).
- There's no single source of truth for employee birthday data, opt-outs, or photos, so the burden falls on individual memory or scattered spreadsheets.
- Manual design work doesn't scale — at 500+ employees, daily manual poster creation is not sustainable.

BirthdayOS solves this by turning birthday recognition into a reliable, automated daily job with a lightweight human-in-the-loop approval step.

## 3. Goals

- **Eliminate manual poster creation.** HR should never open a design tool for a routine birthday.
- **Guarantee consistency.** Every employee gets the same quality of recognition, every time, regardless of company size.
- **Preserve human control.** HR retains final say over what actually goes out (approve/regenerate/skip) — v1 does not auto-send unattended.
- **Scale from 50 to 5,000+ employees** without added operational overhead.
- **Respect employee preferences.** Employees who opt out are never included.

### Success Metrics

- % of eligible birthdays that generate a poster automatically (target: 100%)
- Time HR spends per day on birthday tasks (target: under 5 minutes for review/approval)
- % of posters approved without regeneration (proxy for template/data quality)
- Zero missed birthdays due to system error (excluding opt-outs)
- Correct handling of Feb 29 birthdays in non-leap years (100% accuracy)

## 4. Target Users / Personas

| Persona | Role | Needs |
|---|---|---|
| **HR / People Ops Admin** | Owns employee data, reviews and approves daily posters | Simple digest view, fast approve/regenerate/skip actions, confidence data is accurate |
| **Employee** | Recipient of recognition, optional data/photo contributor | Accurate name/photo, ability to opt out |
| **System Admin / IT** | Configures integrations (Slack, Teams, email, WhatsApp), manages employee data imports | Reliable scheduler, clear error/failure visibility, data validation |

## 5. Scope

### In Scope (v1.0)

- Employee data storage: name, birthdate, photo, department/team (optional), opt-out flag
- Data validation on import/entry (required fields, duplicate detection)
- Automatic fallback avatar generation when no photo is available
- Single master HTML/CSS poster template with placeholder-based personalization (`{{EmployeeName}}`, `{{PhotoPlaceholder}}`, etc.)
- Daily, timezone-aware scheduler (default run time 9:00 AM local) that detects today's birthdays
- Feb 29 edge-case handling (defined policy — see §7.3)
- Poster rendering to isolated PNG/JPG files, stored in dated object storage (e.g., `/posters/2026-07-21/`)
- Daily HR digest showing all generated posters for the day
- HR actions per poster: **Approve**, **Regenerate**, **Skip**
- Delivery to configured channels after approval: Email, Slack, Teams, WhatsApp
- Opt-out enforcement (opted-out employees excluded from generation entirely)

### Out of Scope (v1.0 — deferred to future phases)

- Employee self-service photo/profile uploads
- Multiple template/theme options or per-team customization
- Fully unattended auto-send (no HR approval step)
- Multi-language poster support
- Analytics/reporting dashboard on engagement (e.g., reactions, views)
- Anniversary/other milestone celebrations (work anniversaries, promotions)

## 6. User Flow

1. **Setup (one-time/ongoing):** Admin imports/maintains employee records (name, birthdate, photo, opt-out status) in the data store.
2. **Daily trigger:** Scheduler runs at the configured local time per timezone group, queries for employees whose birthday matches today's date.
3. **Filtering:** System excludes opted-out employees.
4. **Generation:** For each remaining employee, the template engine renders the master template with that employee's data (using fallback avatar if no photo), producing an isolated poster image.
5. **Storage:** Generated posters are saved to dated object storage.
6. **Digest:** HR receives a daily digest (email/dashboard) listing today's birthdays with poster previews.
7. **Review:** For each poster, HR chooses:
   - **Approve** → poster queued for delivery via configured channels
   - **Regenerate** → template re-renders (e.g., after a photo fix or data correction)
   - **Skip** → poster is not sent this cycle
8. **Delivery:** Approved posters are sent through the configured channel(s) (Email, Slack, Teams, WhatsApp).

## 7. Functional Requirements

### 7.1 Data Management

- Store per-employee: unique ID, full name, birthdate, photo (optional), timezone/location (for scheduling), opt-out flag.
- Validate data on entry/import: required fields present, birthdate is a valid date, no duplicate employee IDs.
- If no photo is present, automatically generate a fallback avatar (e.g., initials-based or generic silhouette) so poster generation never blocks on missing assets.
- Support marking an employee as opted-out at any time; opted-out employees are permanently excluded from generation until reversed.

### 7.2 Template Engine

- Maintain a single master HTML/CSS template for v1.
- Template uses named placeholders (e.g., `{{EmployeeName}}`, `{{PhotoPlaceholder}}`, `{{Department}}`) that are substituted with employee-specific data at render time.
- Rendering must handle missing optional fields gracefully (e.g., omit department line if not set).

### 7.3 Scheduler & Generation

- Daily job, timezone-aware — runs at a configurable default time (9:00 AM) relative to each employee's local timezone/location, so global teams get posters at their local morning.
- Detects all employees whose birthdate (month/day) matches the current date in their timezone.
- **Feb 29 policy:** In non-leap years, employees born on Feb 29 are celebrated on Feb 28 (configurable, but this is the default fallback rule).
- Each poster is generated in isolation (one employee's failure does not block others).
- Output format: PNG or JPG, saved to dated object storage paths for auditability and reuse.

### 7.4 Approval & Delivery

- HR receives a daily digest (before/at the point deliveries would go out) summarizing all posters generated that day.
- Digest supports three actions per poster: Approve, Regenerate, Skip.
- No poster is delivered without explicit Approve action (v1 has no unattended auto-send).
- Delivery channels are configurable per organization: Email, Slack, Teams, WhatsApp — at least one must be configured for delivery to occur.
- Delivery failures (e.g., channel API error) must be visible to HR/Admin, not silently dropped.

## 8. Non-Functional Requirements

- **Scalability:** Must support 50–5,000+ employee organizations without degradation in daily job completion time.
- **Isolation & resilience:** A failure generating one employee's poster must not prevent others from generating.
- **Auditability:** Dated storage of generated posters provides a historical record of what was generated and when.
- **Timezone correctness:** Scheduling and birthday detection must be correct across all supported timezones, including DST transitions.
- **Data privacy:** Employee photos and personal data (birthdate) must be handled per applicable data protection requirements; opt-out must be honored immediately and reliably.

## 9. Risks & Open Questions

- What is the exact fallback rule for Feb 29 — Feb 28, Mar 1, or organization-configurable? (Default assumed: Feb 28.)
- What happens if HR does not review the digest before the intended send time — does delivery wait indefinitely, or is there a cutoff/reminder?
- What are the specific data source(s) for employee records in v1 (HRIS integration vs. manual CSV import)? Not yet defined.
- Photo storage/privacy requirements (retention period, access controls) need definition.
- Rate limits/quotas for Slack/Teams/WhatsApp/Email delivery at high employee volume (e.g., large single-day birthday clusters).

## 10. Future Considerations (Post-v1)

- Employee self-service photo and profile uploads
- Multiple template/theme options, per-team or per-region branding
- Fully unattended auto-send mode (opt-in, bypassing manual approval)
- Work anniversaries and other milestone recognition
- Engagement analytics (opens, reactions)
