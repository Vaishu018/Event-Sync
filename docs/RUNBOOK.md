# Event Sync Runbook

Operational reference for running Event Sync in production. For architecture/design rationale, see the `sessions/SESSION_*.md` Implementation Notes — this file is action-oriented only.

## Recovering from a missed daily run

The hourly watchdog (`scheduleMissedRunWatchdog`, started automatically by `npm run scheduler`) fires a `critical` alert via whatever `AlertChannel` is wired in when a timezone group has no `DailyRunRecord` for today past its expected run time + grace period (default: 9:00 AM local + 2 hours).

To backfill a missed day:

```bash
# Local development (tsx runs the TypeScript source directly)
npm run rerun -- --date 2026-07-22 --timezone America/New_York
npm run rerun -- --date 2026-07-22 --all-timezones

# Against a deployed container — the runtime image only has production
# dependencies installed (`npm ci --omit=dev` in the Dockerfile), so `tsx`
# (a devDependency) isn't there; run the compiled JS directly instead:
docker compose run --rm api node dist/cli/rerun.js --date 2026-07-22 --timezone America/New_York
docker compose run --rm api node dist/cli/rerun.js --date 2026-07-22 --all-timezones
```

This re-runs detection + rendering for that exact date and persists a *new* `DailyRunRecord` (re-runs never overwrite the original — `runRecords.listByDate` will show both). The digest (`GET /digest/:date`) always reflects the latest render per employee, so HR sees the recovered posters without any extra step.

## Manually re-approving or re-sending a poster

- **Via the digest UI**: open `http://<api-host>/`, pick the date, use Approve / Skip / Regenerate on the poster's card. Delivery status per channel (if any delivery has been attempted) shows directly on the card.
- **Via the API** (what the UI calls under the hood):
  ```bash
  curl -X POST http://<api-host>/digest/2026-07-22/<employeeId>/approve -H "Content-Type: application/json" -d '{"actor":"you@example.com"}'
  curl -X POST http://<api-host>/digest/2026-07-22/<employeeId>/regenerate -H "Content-Type: application/json" -d '{"actor":"you@example.com"}'
  ```
- **Re-sending after approval** (e.g. a channel failed and you fixed the webhook config): re-run delivery for the date — it re-delivers every currently-`approved` poster, skipping any channel that already has a `sent` record for that employee+date and retrying only the ones that never succeeded (missing, or previously `failed`).
  ```bash
  npm run deliver -- --date 22/07/2026                                        # local dev — DD/MM/YYYY
  docker compose run --rm api node dist/cli/deliver.js --date 22/07/2026      # deployed container
  ```

## Adding a new employee timezone group

1. Import the employee(s) with the new IANA timezone (CSV import or direct API/service call — see Session 1).
2. **Restart the scheduler process** (`npm run scheduler` / redeploy the `scheduler` container). Timezone groups are discovered once at startup via `listDistinctTimezones` and cron jobs are created for that snapshot — a brand-new timezone gets no cron job until the process restarts. This is a known limitation, not a bug to work around; restarting the scheduler is cheap and safe (it doesn't hold any in-flight state between runs).
3. Confirm the new group is scheduled: the startup log line (`Scheduled daily birthday job for N timezone group(s): ...`) should list it.

## Deployment

```bash
cp .env.example .env   # fill in DATABASE_URL and at least one delivery channel's credentials
docker compose build
docker compose run --rm migrate   # applies prisma/migrations/ — do this before first `up` and after any schema change
docker compose up -d db api scheduler
```

- `api` serves the digest UI + API (`PORT`, default 3000).
- `scheduler` is a long-running process; it never exits on its own.
- `posters/` is a named Docker volume (`posters-data`) shared between `api` and `scheduler` so rendered images survive container restarts and are servable by the API.
- CI (`.github/workflows/ci.yml`) runs `prisma migrate deploy` against a real Postgres service container on every push, so a broken migration fails the build before it reaches production.

## Monitoring & alerts

- `ConsoleAlertChannel` / `ConsoleNotificationChannel` (the defaults wired into `startScheduler.ts`, `cli/rerun.ts`, `cli/deliver.ts`) log to stdout — in production, capture that output with your platform's log aggregation and alert on `[ALERT:critical]` / `[ALERT:warning]` lines, or replace the channel with a real implementation (PagerDuty/Slack/email) behind the same `AlertChannel`/`NotificationChannel` interfaces (`src/monitoring/alerts.ts`, `src/notifications.ts`) — no call sites need to change, only what gets constructed in the entrypoint scripts.
- Alerts fire for: render failures within a run (`renderer`, warning), the daily job itself crashing (`scheduler`, critical), a missed run past the grace period (`scheduler`, critical), and delivery failures (`delivery`, warning, from `cli/deliver.ts`).
- `npm run loadtest` is a manual verification tool (not part of CI — too slow/heavy), not a regression suite. Re-run it after any change to the render/digest/delivery pipeline's core loop to sanity-check scale behavior hasn't regressed.

## Finalized policy decisions (PRD §9 open questions)

- **Feb 29 fallback**: employees born Feb 29 are celebrated Feb 28 in non-leap years (Session 4, `birthdayMatchKeysForDate`). Confirmed as final — this is a hardcoded rule, not an org-level setting; making it configurable would require a small, isolated change to that one function if ever needed.
- **Digest no-action timeout**: no auto-action. A pending poster stays pending indefinitely until HR explicitly approves/skips — v1 never auto-sends or auto-skips. The missed-run watchdog is a separate concept (detects the *scheduler* failing to run at all, not HR failing to review).
- **Photo storage/retention**: retained indefinitely, with the same access as the employee record itself (no separate retention job, no additional access-control layer beyond what already gates the employee/poster data). Revisit if compliance requirements change.
- **Rate limits at high volume**: `PosterRenderer.renderForDate` and `DeliveryService.deliverApprovedForDate` both accept a `concurrency` option (env: `RENDER_CONCURRENCY`, `DELIVERY_CONCURRENCY`) bounding how many employees are processed in parallel, rather than firing unbounded simultaneous requests at a channel API. See `npm run loadtest` for measured throughput.

## Known limitations

- `cli/deliver.ts` takes `--date` as `DD/MM/YYYY` (e.g. `--date 01/01/2000`) and converts it internally to the `YYYY-MM-DD` form every other date in the system (DailyRunRecord, PosterApproval, DeliveryRecord, poster file paths, `GET /digest/:date`) already uses — that internal format is unchanged, only the CLI's input format differs.
- Scheduler timezone discovery is startup-only (see "Adding a new employee timezone group" above).
- No live production Postgres/Slack/Teams/WhatsApp/SMTP credentials exist in the development environment this project was built in — the Prisma-backed repositories and delivery channels were verified against a real, temporary local Postgres instance and a real local HTTP server respectively (see Session 7's implementation notes), but never against actual production infrastructure. Treat first deployment as a first real integration test, not a formality.
