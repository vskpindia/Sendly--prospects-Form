# Testing Guide

This guide tells you what to test at each implementation checkpoint. Use it together with the implementation plan and the manual testing checklist.

## General Rules

- Run the automated tests for the current checkpoint before doing any manual checks.
- Do not move to the next checkpoint if a current checkpoint test is failing.
- Treat manual checks as confirmation of behavior and boundaries, not a substitute for automated coverage.
- Keep invalid-token, duplicate, throttle, signature-verification, sanitization, status-transition, and backup-coverage regressions in automated suites. Do not repeat them manually unless you are diagnosing a live issue.
- When a new requirement is added later, first decide which checkpoint it belongs to and add or extend tests in that layer before implementation.
- Unless you are explicitly executing the pre-integration intake plan, do not spend time testing prospect-intake flows until `Checkpoint B` is complete. They are intentionally deferred in the full Phase 1 sequence.

## Local Setup

Use these commands once the workspace has been bootstrapped:

```bash
pnpm install
pnpm test
```

Use these commands during local development:

```bash
pnpm --filter web dev
pnpm --filter web vitest run
pnpm --filter gas vitest run
```

Use this command for browser tests once Playwright is configured:

```bash
pnpm playwright test
```

## Pre-Integration Checkpoint

Goal: prove the public intake shell is ready for fast client integration before the live referral engine code, Apps Script writer, and `Prospects` sheet arrive.

Use this checkpoint only for the pre-integration branch described in `docs/plans/2026-04-04-public-intake-pre-integration-implementation.md`. It is intentionally local and adapter-backed. It reduces later integration risk, but it does not replace `Checkpoint C` or any real Google Sheets, Apps Script, sender, or domain verification.

Run:

```bash
pnpm --filter @sendly/shared vitest run packages/shared/tests/workspace-smoke.test.ts
pnpm --filter @sendly/shared vitest run packages/shared/tests/submission-schema.test.ts packages/shared/tests/normalize.test.ts packages/shared/tests/submission-policy.test.ts packages/shared/tests/fraud-contract.test.ts packages/shared/tests/private-writer-contract.test.ts packages/shared/tests/prospect-sheet-contract.test.ts
pnpm --filter web vitest run apps/web/tests/health-route.test.ts apps/web/tests/referral-route.test.tsx apps/web/tests/referral-form.test.tsx apps/web/tests/request-guards.test.ts apps/web/tests/submission-route.validation.test.ts apps/web/tests/private-append-auth.test.ts apps/web/tests/fraud-challenge.test.ts apps/web/tests/runtime-log-redaction.test.ts apps/web/tests/submit-prospect.test.ts apps/web/tests/mock-adapters.test.ts apps/web/tests/config-request-metadata.test.ts
pnpm vitest run tests/integration/preintegration-submission-flow.test.ts
pnpm exec playwright test tests/e2e/referral-submission.spec.ts
```

Then verify manually:

- Start the local web app and confirm the root page and `/api/health` respond without exposing workbook IDs, signing details, or other private config.
- Open `/ref/abc123456789def0` and confirm the form renders the required fields, honeypot wiring, and fraud challenge input.
- Submit one accepted fixture payload and one queue-suppressed fixture payload and confirm the UI reports confirmation state truthfully rather than claiming an email is pending when it was not queued.
- Review `docs/runbooks/public-intake-integration-handoff.md` and `docs/runbooks/prospect-sheet-mapping-template.md` and confirm they still match the current adapter seams and canonical prospect-field contract.

Exit criteria:

- Do not call this checkpoint integrated, staging-ready, or launch-ready.
- Require automated proof that the shared contracts, public route, request guards, fraud challenge path, fake private writer, fake confirmation queue, and browser flow all work without hardcoding client workbook IDs, column order, endpoint URLs, or provider secrets.
- Require the handoff docs and sheet-mapping template to be current before pausing for client assets.

## Checkpoint A

Goal: prove the workspace, shared contracts, workbook boundary, and onboarding scaffolding are stable enough for real setup work.

Run:

```bash
pnpm vitest run tests/smoke/workspace-layout.test.ts
pnpm --filter @sendly/shared vitest run packages/shared/tests/core-constants.test.ts
pnpm --filter @sendly/shared vitest run packages/shared/tests/log-schema.test.ts
pnpm --filter gas vitest run apps/gas/tests/master-setup.test.ts
pnpm --filter gas vitest run apps/gas/tests/properties.test.ts
pnpm --filter gas vitest run apps/gas/tests/triggers.test.ts
pnpm --filter gas vitest run apps/gas/tests/snapshot-publication.test.ts
pnpm --filter gas vitest run apps/gas/tests/backups.test.ts
```

Then verify manually:

- Review the shared package and confirm constants, config, status enums, and workbook contracts live there.
- Run `masterSetup()` in a test workspace and confirm it creates exactly one business-data workbook with only `Referrers` and `Prospects`.
- Confirm the admin workbook contains `Config`, `Email Settings`, `Public Config`, `System Log`, `Errors`, dashboard tabs, and helper tabs such as `Submission Ledger`, and does not contain business-data sheets.
- Confirm Script Properties persistence and `verifyScriptProperties()` behavior are explicit and testable.
- Confirm log-backup, backup-manifest coverage, restore-readiness checks, and trigger prerequisites are part of setup verification.
- Confirm no public prospect-intake testing has started yet.

Exit criteria:

- Do not pass this checkpoint with only folder or tab existence checks.
- Require one dry-run setup, one negative property-verification test, and automated proof that rerunning setup and snapshot publication stays idempotent.

## Checkpoint B

Goal: prove the internal referrer engine is ready before public intake is activated.

Run:

```bash
pnpm --filter gas vitest run apps/gas/tests/referral-ops.test.ts
pnpm --filter gas vitest run apps/gas/tests/referrer-admin.test.ts
pnpm --filter gas vitest run apps/gas/tests/qr-resilience.test.ts
```

Then verify manually:

- Generate a sample referral link and verify it follows the branded route shape.
- Confirm generated tokens are long enough and unguessable for the configured policy.
- Render a sample welcome email and verify merge tags resolve correctly.
- Verify QR assets are stored by referrer category and that shareable links are written back to `Referrers`.
- Review append-only system and error logs and confirm skips, retries, quota exits, and failures are auditable.
- Review the internal dashboard and confirm it reflects referrer setup state rather than prospect funnel state.
- Confirm automated coverage exists for token collisions, rerun-safe batch resumption, QR fallback and retry, and template merge behavior.

Exit criteria:

- Do not pass this checkpoint with a single token-generation or email-render test.
- Require rerun-safety proof, resume proof, and automated quota or time-limit handling coverage.

## Checkpoint C

Goal: activate the public intake layer only after the internal engine is stable.

Run:

```bash
pnpm --filter web vitest run apps/web/tests/health-route.test.ts
pnpm --filter @sendly/shared vitest run packages/shared/tests/submission-schema.test.ts
pnpm --filter web vitest run apps/web/tests/referral-form.test.tsx
pnpm --filter web vitest run apps/web/tests/submission-route.validation.test.ts
pnpm --filter web vitest run apps/web/tests/intake-policy.test.ts
pnpm --filter web vitest run apps/web/tests/referral-click.test.ts
pnpm --filter web vitest run apps/web/tests/private-append-auth.test.ts
pnpm --filter gas vitest run apps/gas/tests/submission-ledger.test.ts
pnpm --filter gas vitest run apps/gas/tests/private-writer-auth.test.ts
pnpm --filter gas vitest run apps/gas/tests/record-submission.policy.test.ts
pnpm --filter gas vitest run apps/gas/tests/pending-confirmations.test.ts
pnpm playwright test tests/e2e/referral-submission.spec.ts
```

Then verify manually:

- Start the local web app and verify the root page and `/api/health` both respond without exposing private workbook identifiers.
- Open a tokenized referral page and confirm the form renders the expected fields and anti-bot controls.
- Confirm the form includes the required intake fields: first name, last name, email, phone, property address, and comments.
- Confirm branding comes only from the sanitized `Public Config` snapshot.
- Submit a valid payload and confirm the route returns the expected success shape.
- Confirm the accepted row is queued with `Confirmation Status = Pending`, then run the internal confirmation job and verify delivery is decoupled from request success.
- Confirm no noncritical side effects are coupled to request success.
- Confirm automated suites cover invalid-token rejection, duplicate submission handling, throttled submission handling, confirmation suppression, queued confirmation delivery, signature verification, and formula-sanitization at this checkpoint.

Suggested tools:

- browser for the form flow
- `curl`, Postman, or Bruno for API requests

Exit criteria:

- Do not pass this checkpoint with only one valid submission test.
- Require automated evidence for invalid-token rejection, authoritative duplicate protection or throttling, confirmation suppression, and append-only logging.
- Require evidence for private-writer authentication and queue-based confirmation delivery, not just request-path success.

## Checkpoint D

Goal: prove later Phase 1 prospect workflows, suspicious-referral handling, and funnel-aware admin operations behave safely.

Run:

```bash
pnpm --filter gas vitest run apps/gas/tests/manual-attribution.test.ts
pnpm --filter gas vitest run apps/gas/tests/status-transitions.test.ts
pnpm --filter gas vitest run apps/gas/tests/reporting-refresh.test.ts
pnpm --filter gas vitest run apps/gas/tests/prospect-ops.test.ts
```

Then verify manually:

- Review one seeded manual attribution flow and confirm audit rows are appended instead of historical data being overwritten.
- Review suspicious-referral handling and confirm repeated patterns require manual review rather than silent deletion.
- Review funnel metrics and leaderboard recomputation and confirm they derive from source records and config.
- Confirm the status-transition rules and leaderboard refresh behavior are covered by automated tests rather than repeated as manual regression.

Exit criteria:

- Do not pass this checkpoint on isolated helper tests alone.
- Require proof that attribution, status transitions, suspicious-review handling, and derived reporting work against intake-like source data and preserve append-only history.

## Checkpoint E

Goal: prove the system is ready for staging or production verification.

Run:

```bash
pnpm --filter gas vitest run apps/gas/tests/manual-attribution.test.ts
pnpm --filter gas vitest run apps/gas/tests/status-transitions.test.ts
pnpm --filter gas vitest run apps/gas/tests/reporting-refresh.test.ts
pnpm --filter gas vitest run apps/gas/tests/prospect-ops.test.ts
pnpm vitest run tests/integration/submission-flow.test.ts
pnpm vitest run tests/integration/backup-restore-readiness.test.ts
pnpm playwright test tests/e2e/referral-submission.spec.ts
pnpm vitest run tests/smoke/post-deploy-smoke.test.ts
```

Then verify manually:

- Run every item in `docs/runbooks/manual-testing-checklist.md`.
- Verify custom domain routing and TLS on the target environment.
- Verify sender identity plus SPF, DKIM, and DMARC status for the live sending domain.
- Verify backup and restore runbooks are current and include the business-data workbook, admin workbook, and QR assets.
- Perform one non-production restore dry run or documented restore walkthrough before calling the system launch-ready.
- Verify the deployment and rollback runbooks are current.
- Verify suspicious-referral review controls are enabled and understood by the operator.
- Verify any newly added requirement has tests at the right layer and has not broken the public-versus-internal boundary.

Exit criteria:

- Do not call Phase 1 launch-ready until the internal slice, the intake slice, automated backup or restore checks, and the live infrastructure checks have all passed.
