# Session 4: Scheduler & Birthday Detection

**Depends on:** Session 1 (data layer), Session 3 (rendering pipeline)
**PRD sections:** §7.3 Scheduler & Generation

## Goal

Build the timezone-aware daily job that detects today's birthdays per employee timezone, handles the Feb 29 edge case, and triggers poster rendering (Session 3) for each match.

## Context

This is the automation core of BirthdayOS: it's what makes the system run without a human kicking it off each day. It must be correct across timezones and DST, and must apply the org's Feb 29 policy consistently.

## Tasks

- [x] Implement `getEmployeesWithBirthdayToday(timezone, date)` querying Session 1's data layer, excluding opted-out employees
- [x] Implement Feb 29 policy: in non-leap years, treat Feb 29-born employees as having their birthday on Feb 28 (confirm/finalize policy — see Open Questions)
- [x] Set up a scheduled job (node-cron) that runs per configured timezone group at the configured local time (default 9:00 AM), rather than a single global run
- [x] On trigger, call Session 3's `renderPostersForDate` (via `PosterRenderer.renderForDate`) for the matched employees and persist a "daily run" record (date, timezone group, employees matched, render results)
- [x] Handle DST transitions correctly (test with a date around a DST change)
- [x] Add a manual trigger/CLI command to re-run a given date's detection+render (for testing and recovery from a missed run)
- [x] Tests: correct detection across multiple timezones, Feb 29 fallback, opted-out exclusion, DST edge case

## Acceptance Criteria

- [x] Employees are matched to "today" using their own timezone, not server time
- [x] Feb 29 employees are correctly celebrated in non-leap years per the defined policy
- [x] A full day's run (detection → render) produces a persisted run record that Session 5 can read
- [x] Manual re-run command works for backfilling/recovering a missed day

## Implementation Notes

- `src/birthdayDetection.ts` — `localDateString(instant, timezone)` uses `Intl.DateTimeFormat("en-CA", { timeZone })`
  to resolve an instant to a `YYYY-MM-DD` calendar date as observed in that IANA zone (en-CA formats directly as
  YYYY-MM-DD). This is what makes detection timezone-correct rather than server-time-correct: verified with a test
  where the same instant is `2025-12-31` in New York but already `2026-01-01` in Tokyo.
- `birthdayMatchKeysForDate(dateStr)` implements the Feb 29 policy (PRD §7.3 default): if the date is Feb 28 in a
  non-leap year, it also matches Feb 29-born employees. In a leap year, Feb 28 and Feb 29 stay distinct (no
  fallback needed since Feb 29 actually exists that year) — tested explicitly so the fallback can't accidentally
  fire year-round.
- `getEmployeesWithBirthdayToday(repo, timezone, date)` scopes matches to employees whose *own* `timezone` field
  equals the requested group — necessary because `EmployeeRepository.findByBirthdayMonthDay` is a plain calendar
  lookup across all employees regardless of timezone; without this filter the same person could be matched by
  every timezone's cron run. Opted-out exclusion is inherited for free from `findByBirthdayMonthDay`'s existing
  contract.
- `src/scheduler.ts` — `runDailyJob(deps, timezone, date)` is the single function used by both the live cron
  job and the manual re-run CLI; it takes an already-resolved `date` rather than "now" so backfilling a specific
  past date and live "today" both flow through identical logic. `scheduleDailyJobs` creates one `node-cron` task
  per timezone group with that timezone passed as the `{ timezone }` cron option, so each fires at local 9AM
  regardless of the server's own timezone.
- DST correctness relies on node-cron's built-in timezone-aware scheduling rather than any manual offset math:
  verified via `task.getNextRuns()` that the same cron task's UTC fire time shifts from `13:00Z` to `14:00Z`
  across the 2026-11-01 America/New_York fall-back (both are 9:00 AM local, either side of the transition).
- `src/runRecordRepository.ts` / `runRecordTypes.ts` — new repository pair (`InMemoryRunRecordRepository` +
  `PrismaRunRecordRepository`, following Session 1's repository pattern) persisting `DailyRunRecord { date,
  timezone, employeeIds, succeeded, failed }`. Each re-run creates a new record rather than overwriting, so a
  manual backfill doesn't destroy the original attempt's audit trail; `findByDateAndTimezone` returns the most
  recent one for convenience, `listByDate` returns all timezone groups' runs for a date (for Session 5's digest).
  Added a `DailyRunRecord` Prisma model (`prisma/schema.prisma`) for production parity.
- `src/cli/rerun.ts` (`npm run rerun -- --date YYYY-MM-DD --timezone <tz>[,<tz>...]` or `--all-timezones`) — manual
  backfill/recovery command. `parseArgs` is exported and unit-tested directly (no DB needed).
- `src/startScheduler.ts` (`npm run scheduler`) — production entrypoint: discovers every distinct employee
  timezone via `listDistinctTimezones` and calls `scheduleDailyJobs` for all of them.
- `npm run preview:scheduler` (`src/previewScheduler.ts`) — end-to-end demo using in-memory repos + the *real*
  Playwright rasterizer: creates employees across two timezones plus one opted-out person sharing today's
  birthday, runs `runDailyJob` for each timezone group, and confirms (by actually running it) that each group
  matches only its own employee and the opted-out person is excluded automatically.

## Re-audited when asked to verify this session was actually complete

This session's own files kept growing in later sessions without this doc ever being updated to say so:

- **`SchedulerDeps` grew** (Session 5, Session 7): `notifier?` (Session 5, pings HR that a digest is ready),
  `alerts?` and `renderConcurrency?` (Session 7 — `alerts` fires on render failures within a run and on the
  job itself crashing; `renderConcurrency` controls how many employees render in parallel, default 1).
- **`scheduleMissedRunWatchdog` was added to this same file** (Session 7): a separate hourly cron, independent
  of the per-timezone daily jobs, that alerts when a timezone group has no `DailyRunRecord` past its expected
  run time + grace period.
- **`localHourMinute` was added to `birthdayDetection.ts`** (Session 7), used by the watchdog above.
- **The "not verified against a live DB" claims below were wrong as of Session 7** and are now stale: this
  session's Prisma path was in fact verified against a live database. Fixed here:
  - `PrismaRunRecordRepository` — exercised directly against a real, temporary local Postgres instance in
    Session 7 (round-tripped a `DailyRunRecord`'s `String[]`/`Json` columns correctly).
  - `src/cli/rerun.ts`'s actual `main()` — never specifically re-verified until now. Ran it for real just now:
    spun up another temporary Postgres, created a real employee with today's birthdate, ran
    `npx tsx src/cli/rerun.ts --date <today> --timezone UTC` against it, and confirmed a real `DailyRunRecord`
    was persisted, a real poster PNG was rendered via Chromium, and the console notification fired — all
    exactly as the CLI's production path is supposed to behave.

## Explicitly Out of Scope

- HR digest UI/approval flow (Session 5)
- Delivery to channels (Session 6)

## Open Questions (from PRD §9) — resolved in Session 7

- ~~Confirm Feb 29 fallback rule with stakeholders...~~ **Resolved**: kept as Feb 28 (this session's default),
  confirmed explicitly by the user in Session 7 rather than left open. No further action needed; if it ever
  needs to become an org-level setting, the policy is isolated entirely inside `birthdayMatchKeysForDate`.
