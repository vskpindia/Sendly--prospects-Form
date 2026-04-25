# Sendly Referral Engine Phase 1 Design

## Goal

Build a production-grade Phase 1 referral engine from scratch for a single business, with an internal-first rollout, a branded public intake experience activated later in the phase, internal Google Sheets and Apps Script operations, and enough operational tooling to support real delivery without implementing explicit Phase 2 features.

## Locked Decisions

- Single-client deployment and configuration for Phase 1.
- Two spreadsheets for the business:
  - data workbook for `Referrers` and `Prospects`
  - admin workbook for `Config`, `Email Settings`, `System Log`, `Errors`, dashboard, and helper tabs
- The business-data workbook must never hold config, email templates, logs, or dashboard data.
- Sheets-first admin operations through Google Sheets menus and Apps Script.
- Dedicated sender identity or alias for email delivery.
- Internal setup, onboarding, referrer links, QR assets, and welcome sends ship before public intake is activated.
- Public-facing form and URL must not expose Google Apps Script.
- Public surface uses a branded frontend plus serverless API.
- Public stack uses `Next.js` on `Vercel`.
- Public API is the branded entrypoint, but canonical prospect writes and idempotency reservation are executed by a private internal writer.
- The private writer boundary uses signed server-to-server requests with replay protection. No unauthenticated append path is acceptable.
- Authoritative referral-token validation happens in the private writer against live `Referrers` data. Any web-side token lookup is non-authoritative and only for UX.
- A sanitized `Public Config` snapshot is the only branding/config data the public app may read.
- Read-only referrer-index snapshots and click tracking are optional UX accelerators, not Phase 1 reliability prerequisites. If enabled, they must stay PII-free and removable without changing canonical submission behavior.
- Traffic target is moderate volume, roughly `50-500` prospect submissions per day, with a path to scale later.

## Scope

Phase 1 includes:

- business setup and configuration
- referrer onboarding and import support
- `masterSetup()`, Drive folder creation, Script Properties persistence, and readiness verification
- referral token and link generation
- QR code generation with fallback handling
- welcome email delivery
- branded public referral intake form
- prospect submission validation and logging
- throttling, dedupe checks, and invalid token rejection
- append-only logging and error tracking
- internal referrer-setup health dashboarding from Slice 1 onward
- later Phase 1 dashboard and leaderboard support after intake activation
- prospect pipeline statuses
- manual attribution workflows
- nightly or scheduled internal refresh jobs

Phase 1 excludes:

- reward and incentive engine
- referrer self-service portal
- CRM and webhook integrations
- automated follow-up campaign engine
- multi-client admin platform work

## Functional Scope

### Setup and administration

- one-time setup for the business
- configuration of branding, sender identity, base URL, and runtime settings
- separate admin and data workbooks
- Drive folder creation for QR assets and log backups
- Script Properties persistence plus `verifyScriptProperties()` before launch
- Sheets-based admin menus and scheduled jobs

### Referrer management

- import and manage referrers
- generate cryptographically strong referral tokens
- generate referral links
- generate and store QR codes
- track processed flags, batch cursors, and welcome-email delivery state
- optionally publish a PII-free read-only referrer-index snapshot for route UX if the business needs it
- optionally support lightweight referral-link click tracking if that lifecycle signal is worth the added surface area in Phase 1

### Public referral intake

- branded public referral landing page
- referral URL with token-based attribution
- public prospect intake form
- bot controls, validation, and sanitization
- invalid token rejection
- public route rendering must work without any web-readable referrer snapshot; any snapshot is an optimization, not a dependency
- rollout deferred until the internal referrer engine and deployment prerequisites are ready

### Prospect processing

- normalized prospect writes to Google Sheets
- idempotency and duplicate protection across email, phone, address, and household
- throttling rules for repeat submissions
- `Throttled` status logging with confirmation-email suppression
- append-only submission and error logging
- generated submission IDs and attribution fields

### Business operations

- prospect pipeline statuses
- manual attribution from the admin workbook
- referral, qualified, and converted counts per referrer
- leaderboard ranking by volume and conversion
- dashboard metrics and scheduled refreshes, with Slice 1 limited to internal referrer-setup health

## Architecture

The system is split into a public surface and a private operational surface in one repository.

The public surface is a branded `Next.js` application deployed on `Vercel` under a custom business domain such as `ref.clientdomain.com`. It serves the referral landing page and intake form and exposes a narrow serverless submission API. The public code is responsible for request validation, token-format checks, input normalization, formula-injection sanitization, bot controls, optional duplicate and throttle prechecks for early UX, optional read-only referrer-index checks for route UX if that feature is enabled, and forwarding accepted submissions to a private internal writer once the later intake slice is activated. Those web-side policy checks are advisory only. The private writer must rerun the authoritative duplicate and throttle policy against live sheet state before any canonical row is appended.

The private surface is an Apps Script package used only for internal operations in this deployment. It creates and verifies the two workbooks, manages configuration, publishes a sanitized public-config snapshot, optionally publishes a read-only referrer-index snapshot for the web layer, installs triggers, backs up logs and operational artifacts, generates referral links and QR assets, sends welcome emails, optionally records link-click events, records prospect submissions through a private append service, delivers queued prospect confirmations, refreshes dashboards, updates counters, and records append-only logs. Apps Script secrets stay in Script Properties, while web-runtime secrets stay in Vercel environment variables; neither belongs in user-editable sheets or public code.

## Workbook Model

The system uses two Google Sheets workbooks.

### Data workbook

- `Referrers`
- `Prospects`

This workbook stores live operational data only.

It must not contain config tabs, email templates, logs, dashboards, or helper metadata.

### Admin workbook

- `Config`
- `Email Settings`
- `Public Config`
- `System Log`
- `Errors`
- `Dashboard`
- `Leaderboard`
- helper tabs for attribution, `Submission Ledger`, trigger state, and backup state

This workbook stores administrative settings, audit trails, metrics, and operational controls.

It is the only place where `Config`, `Email Settings`, logs, errors, and dashboard tabs may live in Phase 1.

## Data Model

### Referrers

Key columns:

- `Referrer ID`
- `Customer ID`
- `First Name`
- `Last Name`
- `Email`
- `Phone`
- `Category`
- `Property`
- `Referral Token`
- `Referral URL`
- `QR Asset URL`
- `Link Generated At`
- `Link Click Count` if click tracking is enabled
- `Last Link Clicked At` if click tracking is enabled
- `Link Processed`
- `QR Processed`
- `Invitation Status`
- `Welcome Email Sent`
- `Welcome Email Processed`

Referral, qualified, converted, and leaderboard metrics are derived reporting outputs computed from `Prospects` and lifecycle events. They belong in `Dashboard` and `Leaderboard` outputs or in clearly rebuildable caches, not as authoritative source-of-truth fields on `Referrers`.

### Prospects

Key columns:

- `Submission ID`
- `Received At`
- `Referral Token`
- `Referrer ID`
- `Referrer Name`
- `Prospect First Name`
- `Prospect Last Name`
- `Prospect Email`
- `Prospect Phone`
- `Property Address`
- `Comments`
- `Normalized Email`
- `Normalized Phone`
- `Normalized Address`
- `Household Key`
- `Idempotency Key`
- `Dedupe Fingerprint`
- `Confirmation Status`
- `Confirmation Sent At`
- `Source IP Hash`
- `Device Signature`
- `Request Fingerprint`
- `Suspicious Flags`
- `Requires Manual Review`
- `Attribution Mode`
- `Pipeline Status`
- `Submission Status`
- `Email Sent`
- `Attributed By`
- `Attributed At`
- `Manual Attribution Reason`

## Public Intake Flow

1. The public intake slice remains inactive until setup, onboarding, referrer links, QR assets, welcome sends, sender identity, and deployment prerequisites are ready.
2. A referrer shares a branded referral link containing a referral token.
3. A prospect lands on the branded public page and submits the intake form.
4. The `Next.js` API validates method, origin, payload shape, rate limits, and bot controls.
5. Inputs are normalized and sanitized before matching or persistence.
6. If the product explicitly enables snapshot-backed route UX, the route may use a read-only referrer-index snapshot for early UX checks or clean `404` handling, but that snapshot is not the authoritative validator.
7. If click tracking is enabled, a lightweight click event can be recorded when a valid referral page is opened so the lifecycle can support `Link Clicked` later without coupling clicks to submission writes.
8. Known-token submissions produce an idempotency key, dedupe fingerprint, and request-telemetry payload.
9. Duplicate and throttle policy can be evaluated in the public API for fast user feedback, but those results are not authoritative.
10. The private writer reruns normalization plus duplicate and throttle evaluation against live `Prospects` data while holding the same write lock used for idempotency reservation.
11. The public API forwards the canonical payload to a private internal writer instead of appending directly.
12. The web-to-GAS request is signed with a shared secret, timestamp, and body signature. The private writer rejects stale or invalid signatures before any lookup or write occurs.
13. The private writer validates the referral token against live `Referrers`, uses Apps Script `LockService` plus a `Submission Ledger` helper tab to reserve the idempotency key, assigns a submission ID, applies the authoritative duplicate and throttle outcome, appends one canonical row to `Prospects`, appends a log entry, and returns the recorded outcome.
14. Accepted non-throttled rows are stored with `Confirmation Status = Pending`, while throttled rows are still appended with their canonical suppressed outcome.
15. Downstream actions such as queued prospect confirmation email, counter refresh, leaderboard updates, and dashboard recalculation happen through internal jobs, not in the request path.

## Reliability Model

Because Google Sheets is on the write path, the system must behave like an event logger rather than an interactive database.

- Keep the request path narrow and deterministic.
- Use append-only writes for prospect intake and logs.
- Use idempotency keys so safe retries do not create duplicate leads.
- Use a `Submission Ledger` helper tab plus Apps Script `LockService` to reserve idempotency keys before row creation.
- Let retries or concurrent requests return the existing recorded outcome when a ledger entry already exists.
- Make duplicate and throttle policy authoritative inside the private writer under the same live-sheet read and lock used for idempotency reservation. Web-side policy checks are only advisory and must never be the final write decision.
- Treat the private writer as the authoritative token validator so stale read-side caches cannot create false accepts.
- If snapshot-backed route UX or click tracking is enabled, keep those features separate from canonical prospect writes.
- Separate user response success from noncritical downstream processing.
- Put every side effect behind processed flags and rerunnable batch cursors.
- Record structured errors for every failed operation with enough metadata to trace recovery steps.
- Treat reporting metrics as derived state from source rows and lifecycle events. Any cache must be rebuildable and must never drive canonical workflow decisions.
- Keep documented backup and restore paths for the business-data workbook, admin workbook, and QR assets, and emit machine-checkable backup manifests and restore-readiness state so coverage is verifiable before launch.

## Security Model

- Public pages must not expose Apps Script URLs, Google-hosted forms, or internal workbook IDs.
- Apps Script secrets stay in Script Properties. Web-runtime secrets stay in Vercel environment variables.
- The public web app reads only the sanitized `Public Config` snapshot through a server-side adapter, never raw `Config` or `Email Settings` data.
- Any web-readable referrer-index snapshot must contain only the minimum fields needed for route rendering and freshness checks, not raw business or contact data.
- Public web-runtime logs must use a strict allowlist and must never emit raw submission payloads, normalized prospect data, request signatures, secrets, or workbook IDs.
- Public API validates allowed origin, payload schema, referral token format, and input size.
- The private writer verifies signed request headers, request age, and body integrity before any live token lookup or sheet write.
- Free-text fields are sanitized to prevent spreadsheet formula injection.
- Suspicious-repeat patterns should be flagged for manual review rather than silently removed from history.
- Abuse detection uses `Source IP Hash`, `Device Signature`, and `Request Fingerprint` fields captured at submission time.
- Admin actions such as manual attribution and status updates are restricted to internal workbook users.
- Logs must be append-only and preserve a dispute-safe audit trail.
- Custom domain, TLS, sender identity, SPF, DKIM, and DMARC are launch requirements, not optional polish.

## Operational Features

Phase 1 includes the business-ops functions selected during scoping:

- Slice 1 referrer-setup health metrics such as imported rows, links generated, QR coverage, welcome sends, failures, and last run time
- queued prospect confirmation delivery after intake is active
- referral counts per referrer
- prospect pipeline statuses such as `New`, `In Review`, `Qualified`, `Won`, and `Lost`
- manual attribution from admin-only flows
- sortable leaderboard driven by volume and conversion metrics after intake activation
- dashboard metrics for total referrers, active links, submissions, funnel counts, and top performers after intake activation

## Testing Strategy

Phase 1 should automate most regression coverage so manual QA is limited to launch-critical checks.

Checkpoint completion requires more than trivial happy-path tests. Each milestone must prove rerun safety, negative-path handling, and the workbook boundary in addition to primary success cases.

### Automated Verification

Automated coverage should focus on production risks:

- unit tests for shared schemas, normalization, token generation, collision handling, processed flags, and dedupe fingerprints
- unit tests for shared submission policy, log schema enforcement, and private-writer signature helpers
- rerun-safety tests for `masterSetup()`, idempotent trigger installation, and idempotent publication of `Public Config`
- contract tests for any enabled published referrer-index snapshot to verify allowed fields only, freshness metadata, and exclusion of unnecessary PII
- route and service tests for invalid token rejection, idempotent writes, signed private-write requests, append-only logging, confirmation suppression, web-runtime log redaction, and response contracts
- if click tracking is enabled, route and service tests for click-event recording that prove it is non-blocking and does not affect canonical writes
- Apps Script tests for authoritative writer-side duplicate and throttle decisions, QR provider fallback and retry behavior, shareable-link persistence, email template merge behavior, private-writer request verification, status transition rules, manual attribution audit logging, dashboard or counter recalculation jobs, and backup-manifest or restore-readiness verification
- mocked integration tests covering the full intake path from validated payload to prospect-row append and log-row creation
- browser end-to-end tests for happy-path submission, invalid token rejection, duplicate submission handling, throttled submission handling, and rate-limited submission handling
- deployment smoke tests against staging or production for health checks, synthetic submission checks, post-write verification, and backup coverage or restore-readiness signals

### Manual Launch Checklist

Manual testing should remain a short release checklist focused on items that are difficult or unsafe to fully automate. Negative-path submission policy, signature validation, sanitization, and backup coverage should be release-gated primarily by automated suites rather than repeated manual regression passes.

- first-time DNS or custom-domain cutover and TLS verification
- sender-identity setup and SPF, DKIM, or DMARC verification
- inbox placement and reply-handling checks using real mailboxes
- visual review of the referral page and form on current desktop and mobile browsers
- one real-user UAT pass using a live referral link and a real inbox
- suspicious-referral review and operator response checks
- rollback readiness and operator-access verification before launch

## Implementation Direction

The repository should be built as a small monorepo with:

- `apps/web` for the public `Next.js` application
- `apps/gas` for internal Apps Script code
- `packages/shared` for shared types, validation schemas, column maps, and utility logic

That structure keeps public and private concerns separated while keeping the single-client Phase 1 build maintainable and ready for later scaling without forcing tenant abstractions into this phase.

## Schema Evolution Discipline

- Treat workbook columns and helper tabs as versioned contracts.
- When a sheet column or helper tab changes, add a migration step and a regression test before relying on the new shape in public or internal code.
- Prefer additive schema changes in Phase 1 so existing workbook rows remain readable during reruns and partial deployments.
