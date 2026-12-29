# Session 6: Delivery Integrations

**Depends on:** Session 5 (approved posters)
**PRD sections:** §7.4 Approval & Delivery (delivery portion)

## Goal

Deliver approved posters to the organization's configured channels: Email, Slack, Teams, WhatsApp — with visible failure handling, not silent drops.

## Context

Only posters marked `approved` in Session 5 reach this stage. Organizations configure one or more channels; delivery must be per-channel pluggable so channels can be added/removed without touching the core pipeline.

## Tasks

- [x] Define a `DeliveryChannel` interface (`send(poster, config) -> DeliveryResult`) so each channel is a self-contained adapter
- [x] Implement Email adapter (e.g., via SES/SendGrid/SMTP)
- [x] Implement Slack adapter (via Slack API/webhook)
- [x] Implement Teams adapter (via Teams webhook/Graph API)
- [x] Implement WhatsApp adapter (via WhatsApp Business API provider)
- [x] Org-level configuration for which channel(s) are enabled and their credentials/targets
- [x] Delivery worker: picks up all `approved` posters, sends via each configured channel, records per-channel success/failure
- [x] Surface delivery failures to HR/Admin (e.g., in the digest UI from Session 5, mark `delivery_failed` with reason) rather than failing silently
- [x] Retry policy for transient failures (e.g., exponential backoff, max retries)
- [x] Tests: each adapter against a mocked API, a forced failure per channel confirming it's surfaced (not swallowed), and multi-channel delivery for a single poster

## Acceptance Criteria

- [x] An approved poster is successfully delivered to every enabled channel for that org
- [x] A failed delivery on one channel doesn't block delivery on other channels, and is visibly reported to HR/Admin
- [x] At least one channel must be configured for delivery to proceed; system clearly errors if none are configured

## Implementation Notes

- `src/delivery/deliveryChannel.ts` — the `DeliveryChannel` interface (`send(poster) -> ChannelSendResult`) is the
  seam every adapter implements; adding a 5th channel means writing one new class, not touching the worker.
- Slack/Teams/WhatsApp (`slackChannel.ts`, `teamsChannel.ts`, `whatsappChannel.ts`) are all outbound-HTTP-based, so
  they share an injected `HttpClient` (`httpClient.ts`) rather than calling `fetch` directly — that's what makes
  them testable against a `FakeHttpClient` without real network calls. Each posts to a configured webhook/API URL
  (Slack Incoming Webhook, Teams `MessageCard` connector, WhatsApp Cloud API `/messages` endpoint with a bearer
  token) referencing the poster image by URL (`posterBaseUrl` + date + employeeId) rather than uploading raw
  bytes — these channels announce the birthday to a shared channel/group, they don't DM the employee.
- Email (`emailChannel.ts`) uses a separate `EmailTransport` seam instead, since SMTP's shape (`sendMail`) doesn't
  fit the HTTP-POST pattern; production implementation wraps nodemailer (`nodemailerEmailTransport.ts`). Unit
  tests use a fake transport; the real nodemailer wiring is verified for real below.
- `src/delivery/retry.ts` — `withRetry` is generic (used for every channel, not delivery-specific), exponential
  backoff, with an injectable `sleep` so tests don't wait through real delays. `DeliveryService.deliverPoster`
  wraps each channel's `send` in this, retrying only that one channel's send, not the whole multi-channel batch.
- `src/delivery/deliveryService.ts` — constructor throws immediately if given zero channels ("system clearly
  errors if none are configured"). `deliverApprovedForDate` isolates each employee's delivery from the rest of
  the batch the same way Session 3's renderer and Session 4's scheduler do — one broken channel adapter can't
  abort delivery for everyone else.
- `src/delivery/buildChannelsFromEnv.ts` — org-level config lives entirely in environment variables
  (`SLACK_WEBHOOK_URL`, `TEAMS_WEBHOOK_URL`, `WHATSAPP_PHONE_NUMBER_ID`/`WHATSAPP_ACCESS_TOKEN`/`WHATSAPP_RECIPIENT`,
  `EMAIL_SMTP_URL`/`EMAIL_TO`/`EMAIL_FROM`); each channel is enabled independently based on whether its required
  variables are present, so an org can mix and match freely without code changes.
- `src/digestService.ts` now optionally takes a `DeliveryRepository` and attaches each digest entry's
  `deliveries: DeliveryRecord[]` — a delivery failure shows up directly on the poster's card in
  `public/digest.html` (new `.delivery-failed` styling) rather than being invisible to HR.
- `src/cli/deliver.ts` (`npm run deliver -- --date YYYY-MM-DD`) — manual delivery trigger: pulls approved posters
  from `DigestService.listApprovedForDate`, builds `PosterDeliveryPayload`s, and runs them through
  `DeliveryService.deliverApprovedForDate` using whatever channels `buildChannelsFromEnv` finds configured.
- Verified for real, not just against the mocked unit tests: `npm run preview:delivery` runs the actual
  `FetchHttpClient` (not the test's fake) against a real local HTTP server standing in for Slack/Teams/WhatsApp,
  with Teams intentionally returning 500 — confirmed the retry fires (2 attempts), the failure is captured with
  the real response body rather than swallowed, and Slack/WhatsApp still succeed independently in the same run.

## Re-audited when asked to verify this session was actually complete

- **`DeliveryService.deliverApprovedForDate` gained a `concurrency` option in Session 7** (default 1, backward
  -compatible), and `cli/deliver.ts` gained alert-firing on any failed delivery attempts (via the `AlertChannel`
  built in that same session) — neither mentioned in this session's original notes even though both are changes
  to this session's own files.
- **Closed the one real gap this doc had flagged as unverified**: Email delivery had only ever been tested
  against a fake `EmailTransport`, never anything real. Spun up a real local SMTP catcher (Mailpit, via Docker)
  and sent an actual message through the real `EmailDeliveryChannel` + `NodemailerEmailTransport` +
  `createSmtpEmailTransport` — confirmed it arrived with the correct From/To/Subject/body and the poster file
  attached (1 attachment), closing the last channel (of all four) that had never been exercised against
  anything beyond a mock.

## Explicitly Out of Scope

- New channels beyond the four listed (none currently planned, but architecture should make adding one straightforward)
- Delivery analytics (opens/reactions) — deferred post-v1 per PRD §10
