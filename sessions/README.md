# BirthdayOS — Implementation Sessions

This directory breaks the [PRD](../PRD.md) into discrete implementation sessions. Each session is scoped to be completable in a single focused work session, builds on the previous one, and ends in a working, testable state.

**Stack:** Node.js + TypeScript, Postgres, Playwright (HTML→PNG rendering), node-cron (scheduling), Express (API). Session 8 adds a React + Tailwind admin app (`admin/`), served by the same Express server.

## Session Index

| # | Session | Depends on | Status |
|---|---|---|---|
| 1 | [Project Setup & Data Layer](SESSION_01_setup_and_data.md) | — | Done |
| 2 | [Template Engine & Fallback Avatars](SESSION_02_template_engine.md) | 1 | Done |
| 3 | [Poster Rendering Pipeline](SESSION_03_rendering_pipeline.md) | 2 | Done |
| 4 | [Scheduler & Birthday Detection](SESSION_04_scheduler.md) | 1, 3 | Done |
| 5 | [HR Approval Digest](SESSION_05_approval_digest.md) | 4 | Done |
| 6 | [Delivery Integrations](SESSION_06_delivery.md) | 5 | Done |
| 7 | [Hardening, Edge Cases & Deployment](SESSION_07_hardening_deployment.md) | 1–6 | Done |
| 8 | [HR Admin Dashboard](SESSION_08_hr_admin_dashboard.md) | 1, 5 | Done |

Session 8 was added after the original 7-session plan, at the user's request — see its file for the architecture decisions made before building it.

## How to use these files

- Start each work session by reading the relevant `SESSION_NN_*.md` file — it has enough context to resume cold, without needing this conversation's history.
- Each file lists: **Goal**, **Context**, **Tasks**, **Acceptance Criteria**, and **Explicitly Out of Scope** (so scope doesn't creep into later sessions' work).
- After finishing a session, update its Status in the table above and check off its tasks in the file itself.
- Open questions from the PRD that block a given session are called out in that session's file under **Open Questions**.
