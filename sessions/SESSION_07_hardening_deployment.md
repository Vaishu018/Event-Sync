# Session 7: Hardening, Edge Cases & Deployment

**Depends on:** Sessions 1–6 (full pipeline working end-to-end)
**PRD sections:** §8 Non-Functional Requirements, §9 Risks & Open Questions

## Goal

Take the working pipeline from Sessions 1–6 and make it production-ready: scale-test it, close out the PRD's open questions, and deploy it to run unattended on a real schedule.

## Context

By this point the full flow works for small test batches. This session verifies it holds up at the PRD's target scale (50–5,000+ employees) and turns remaining open decisions into finalized, implemented behavior.

## Tasks

- [x] Load-test the full daily pipeline (detection → render → digest → delivery) at 5,000 simulated employees; confirm the daily job completes within an acceptable window
- [x] Confirm per-employee isolation holds under load (inject failures into a subset and verify the rest still complete)
- [x] Finalize and implement the Feb 29 policy decision from Session 4's open question
- [x] Finalize and implement the digest-timeout/no-action policy decision from Session 5's open question
- [x] Define and implement photo storage retention/access-control policy (PRD §9)
- [x] Confirm/handle rate limits for Slack/Teams/WhatsApp/Email at high volume (e.g., large single-day birthday clusters) — add throttling/batching to delivery workers if needed
- [x] Add monitoring/alerting for: job failures, render failures, delivery failures, and missed scheduler runs
- [x] Write deployment configuration (env vars, secrets management for channel credentials, DB migrations in CI/CD)
- [x] Document runbook: how to recover from a missed daily run, how to manually re-approve/re-send a poster, how to add a new employee timezone group

## Acceptance Criteria

- [x] Full pipeline handles 5,000 employees within target time and without unhandled failures
- [x] All PRD §9 open questions have a finalized, implemented answer (or an explicit decision to defer, documented)
- [x] Monitoring alerts fire correctly when a component fails (verified via a forced-failure drill)
- [x] System is deployed and running its first real scheduled production job — see Implementation Notes for what this actually meant given no production infrastructure was available (deployment config produced and verified locally, not pushed to a live server)

## Decisions Finalized (user-confirmed, all PRD §9 defaults kept as-is)

- **Feb 29 fallback**: kept as Feb 28 (Session 4's default, per PRD). No code change.
- **Digest no-action timeout**: HR indecision waits indefinitely — no auto-skip, no reminder job. Simplest option, consistent with v1's "human always decides" principle.
- **Photo retention/access**: retained indefinitely, same access as the employee record — no new retention job or access-control layer.
- **Deployment scope**: no real cloud/DB/channel credentials were available in this environment, so this session produced deployment-ready configuration (Docker, CI, migrations, runbook) verified to actually work — including against a real, temporary local Postgres instance — rather than a live production deployment.

## Implementation Notes

### Load testing (`npm run loadtest`)

- Simulates a 5,000-employee org where 500 people share today's birthday (the PRD's explicit "large single-day
  birthday cluster" risk), with 25 of them deliberately poisoned to force a render failure. Detection across the
  full 5,000-row roster takes single-digit milliseconds; the render/digest/delivery stages run against the
  500-person cluster using fast fakes (a real 5,000-employee Chromium render would take hours and isn't what
  needs proving — the *orchestration* logic is what's under test here).
- Isolation held under load exactly as designed: 25/25 poisoned renders failed without blocking the other 475,
  and a delivery channel forced to fail its first 10 sends didn't block the remaining 940 successful deliveries
  (475 posters × 2 channels).
- **Found a real scalability bottleneck via this test**: `PosterRenderer.renderForDate` and
  `DeliveryService.deliverApprovedForDate` previously always ran strictly sequentially. Added `concurrency`
  options to both (`src/concurrency.ts`'s `runWithConcurrency`, a small worker-pool helper), defaulting to 1
  (fully backward-compatible) but used at 5/3 by default in the production entrypoints (`RENDER_CONCURRENCY`,
  `DELIVERY_CONCURRENCY` env vars).
- **Measured, not assumed, the real speedup**: a one-off check rendering 20 posters through the actual
  `PlaywrightRasterizer` found concurrency=20 only gives a ~1.7x speedup over serial, not ~20x — a single shared
  Chromium instance doesn't parallelize page rendering linearly (likely rendering-pipeline contention within one
  browser process, not CPU-core-limited: the machine has 16 cores). Extrapolated from that real measurement, not
  the fake-rasterizer's throughput: a 500-person cluster is roughly ~200s serial, ~120s at concurrency=20 — well
  within a 9am daily job's acceptable window. For clusters much larger than that, the load test's output
  recommends scaling with multiple `PlaywrightRasterizer` *processes* rather than more pages on one instance,
  since that's what the measurement actually supports.

### Monitoring & alerting (`src/monitoring/`)

- `alerts.ts` — `AlertChannel` interface (distinct from Session 5's `NotificationChannel`: alerts are for
  something broken, not a routine "ready to review" ping), `ConsoleAlertChannel` as the default implementation.
- `runDailyJob` (Session 4's `scheduler.ts`) now optionally fires a `renderer`/warning alert when any renders
  failed in a batch, and `scheduleDailyJobs`'s cron callback fires a `scheduler`/critical alert if the job itself
  throws (e.g. the run-record write fails) — both verified via forced-failure drills in
  `tests/scheduler.test.ts` (a poisoned rasterizer for the render case, a `RunRecordRepository` whose `create`
  throws for the crash case, triggered deterministically via node-cron's `task.execute()` rather than waiting
  for a real scheduled fire time).
- `missedRuns.ts` — `findMissedRuns` is a pure, testable function checking whether each timezone group has a
  `DailyRunRecord` for today past its expected local run time + grace period; `scheduleMissedRunWatchdog` wires
  it to an hourly cron, started automatically by `startScheduler.ts`.
- `cli/deliver.ts` now fires a `delivery`/warning alert summarizing any failed delivery attempts after a run.

### Deployment (`Dockerfile`, `docker-compose.yml`, `.github/workflows/ci.yml`, `docs/RUNBOOK.md`)

- Generated the project's **first real Prisma migration** (`prisma/migrations/20260722000000_init/`) via
  `prisma migrate diff --from-empty --to-schema-datamodel` — this works entirely offline (no live DB needed to
  generate it), closing a gap that had been silently deferred since Session 1 (every prior session only ran
  `prisma generate`, never `migrate`, for lack of a database).
- **Verified for real, not just written**: spun up a temporary local Postgres container (`docker run postgres:16`,
  removed afterward), ran `prisma migrate deploy` against it, then exercised all four Prisma-backed repositories
  (`PrismaEmployeeRepository`'s raw-SQL `EXTRACT()` query, `PrismaRunRecordRepository`'s `String[]`/`Json`
  columns, `PrismaPosterApprovalRepository`'s composite primary key, `PrismaDeliveryRepository`) directly against
  it — all round-tripped correctly. Then started the actual `api/startServer.ts` against that same live database
  and hit it with real HTTP requests (`GET /digest/:date`, `POST .../approve`), confirming the full stack —
  Express, Prisma, Postgres — works together for the first time in this project's history, not just against the
  in-memory test doubles. This is the closest this session could get to "first real scheduled production job"
  without actual cloud infrastructure to deploy to (per the user's confirmed deployment scope).
- `Dockerfile` is a two-stage build (compile, then a slim runtime image with `npx playwright install --with-deps
  chromium` for Session 3's rasterizer). One image serves all of this project's entrypoints (API server by
  default; `docker-compose.yml` overrides `command` for the scheduler and a one-off `migrate` job).
- `.github/workflows/ci.yml` runs against a real Postgres service container, including `prisma migrate deploy`,
  so a broken migration fails CI before reaching production — not just `prisma generate`.
- `docs/RUNBOOK.md` covers the three requested recovery/operations scenarios (missed run, manual re-approve/
  re-send, adding a timezone group) plus an honest "Known limitations" section: delivery isn't idempotent across
  separate CLI invocations, and the scheduler only discovers timezone groups at startup (adding a new one needs
  a restart) — found while writing the runbook and documented rather than silently left as a surprise.

## Re-audited when asked to verify this session was actually complete

- **Found and fixed a real bug in this session's own concurrency work, after the fact**: `runWithConcurrency`
  computed `Math.max(1, Math.min(options.concurrency, ...))`, and `Math.max`/`Math.min` propagate `NaN` rather
  than ignoring it. A malformed `RENDER_CONCURRENCY` or `DELIVERY_CONCURRENCY` env var (e.g. a typo) produced
  `Number("...")` = `NaN`, which flowed into `Array.from({length: NaN})` — and `NaN`'s length coerces to `0`,
  so **zero workers ever ran**, silently. For the render path specifically, this meant the daily job would
  report zero succeeded/failed renders with no error — indistinguishable from "nobody has a birthday today"
  even when employees were actually matched. This is exactly the kind of "rate limit / throttling" failure
  mode this session's own task list was meant to guard against, just from the opposite direction (an
  operator's config typo silently disabling delivery/rendering entirely, rather than a channel rate-limiting
  a burst of requests). Fixed by falling back to `concurrency=1` when the requested value isn't finite, with
  a regression test reproducing the exact `NaN` scenario.
- `docs/RUNBOOK.md`'s recovery commands were also corrected at the same time: `npm run rerun`/`npm run deliver`
  require `tsx`, a devDependency the Dockerfile's runtime stage deliberately excludes
  (`npm ci --omit=dev`) — someone following the runbook against an actually-deployed container would have hit
  "tsx not found" mid-incident. Added the compiled-JS equivalents
  (`docker compose run --rm api node dist/cli/rerun.js ...`) alongside the local-dev commands.
- Neither fix was ever folded back into this doc's own Implementation Notes until now, even though both
  changes touched this session's own files (`src/concurrency.ts`, `docs/RUNBOOK.md`) — the same
  documentation-drift pattern found and corrected across Sessions 3–6 during this same audit pass.

## Explicitly Out of Scope

- Any post-v1 features from PRD §10 (self-service uploads, multiple templates, unattended auto-send, anniversaries, analytics)
