# Sendly Referral Engine Phase 1 Verification Matrix

This matrix is created at Task 0 and updated at every checkpoint. It maps each in-scope requirement from `Referral_engine_requirement_doc.md` to planned automated evidence and to the small set of release-only manual checks that cannot be safely or usefully automated.

## Rules

- No in-scope requirement should remain unmapped.
- Automated evidence is the default.
- Manual checks are reserved for infrastructure, real-mailbox behavior, visual review, and one live UAT-style flow.
- Optional UX features such as `snapshot-backed route UX` and click tracking only require evidence if they are explicitly enabled before Task 6.
- The pre-integration intake shell can be verified locally before client handoff, but that evidence is provisional and must be replaced by real `Checkpoint C` and `Checkpoint E` evidence once the live writer, sheet, sender, and deployment are wired.

## Pre-Integration Overlay

Use this overlay only while building the public intake shell before the client shares the live referral engine code, Apps Script writer, and `Prospects` sheet. The evidence below is intentionally adapter-backed and local. It reduces integration risk and provides provisional coverage for the intake-related rows in the main matrix, but it does not satisfy any requirement that depends on a real workbook, sender, or Apps Script deployment.

| Area | Provisional automated evidence | Handoff-only manual check | Replaced by |
| --- | --- | --- | --- |
| Public intake shell | `packages/shared/tests/workspace-smoke.test.ts`, `packages/shared/tests/submission-schema.test.ts`, `packages/shared/tests/normalize.test.ts`, `apps/web/tests/health-route.test.ts`, `apps/web/tests/referral-route.test.tsx`, `apps/web/tests/referral-form.test.tsx`, `apps/web/tests/request-guards.test.ts`, `apps/web/tests/submission-route.validation.test.ts`, `apps/web/tests/fraud-challenge.test.ts`, `apps/web/tests/runtime-log-redaction.test.ts`, `apps/web/tests/config-request-metadata.test.ts` | Local visual review of `/ref/abc123456789def0` plus `/api/health` | `Checkpoint C` |
| Fake-provider submission flow | `packages/shared/tests/submission-policy.test.ts`, `packages/shared/tests/private-writer-contract.test.ts`, `packages/shared/tests/prospect-sheet-contract.test.ts`, `apps/web/tests/private-append-auth.test.ts`, `apps/web/tests/submit-prospect.test.ts`, `apps/web/tests/mock-adapters.test.ts`, `tests/integration/preintegration-submission-flow.test.ts`, `tests/e2e/referral-submission.spec.ts` | Local accepted and queue-suppressed submissions using the fixture challenge tokens and fixture emails | `Checkpoint C` |
| Integration handoff readiness | Contract tests above plus the current adapter seams in `apps/web/src/adapters` | Review `docs/runbooks/public-intake-integration-handoff.md` and `docs/runbooks/prospect-sheet-mapping-template.md` before pausing for client assets | Client handoff and then `Checkpoint C` |

## Matrix

| Area | Requirement | Planned automated evidence | Release-only manual check | Owning checkpoint |
| --- | --- | --- | --- | --- |
| Setup boundary | Business-data workbook contains only `Referrers` and `Prospects`; admin tabs stay separate | `packages/shared/tests/column-contracts.test.ts`, `apps/gas/tests/master-setup.test.ts`, `apps/gas/tests/workbook-contracts.test.ts` | None | Checkpoint A |
| Setup idempotence | `masterSetup()`, Script Properties, and trigger installation are rerun-safe | `apps/gas/tests/master-setup.test.ts`, `apps/gas/tests/properties.test.ts`, `apps/gas/tests/triggers.test.ts` | One dry run in a non-production Google workspace | Checkpoint A |
| Schema discipline | Workbook changes are additive, versioned, and migration-tested | `packages/shared/tests/schema-version.test.ts`, `apps/gas/tests/schema-migrations.test.ts` | None | Checkpoint A and D |
| Referrer import quality | Required columns, duplicate identifiers, and invalid import rows are rejected before link generation | `apps/gas/tests/referrer-import.test.ts` | Operator review of import runbook only | Checkpoint A |
| Public config privacy | Public app reads only sanitized `Public Config`; no raw admin-sheet access | `apps/gas/tests/snapshot-publication.test.ts` for `Public Config`, `apps/web/tests/health-route.test.ts` | Preview environment spot-check | Checkpoint A and C |
| Referral token safety | Tokens are cryptographically strong, collision-safe, and rerun-safe | `apps/gas/tests/referral-ops.test.ts` | None | Checkpoint B |
| Long-run safety | Batch cursors and processed flags survive Apps Script time and quota limits | `apps/gas/tests/referral-ops.test.ts`, `apps/gas/tests/referrer-admin.test.ts`, `apps/gas/tests/qr-resilience.test.ts` | One mixed referrer batch in a non-production workspace | Checkpoint B |
| QR resilience | QR generation uses fallback, bounded retry, and shareable-link persistence | `apps/gas/tests/qr-resilience.test.ts`, `apps/gas/tests/referrer-admin.test.ts` | One non-production QR batch smoke pass | Checkpoint B |
| Welcome email safety | Welcome sends are merge-safe, quota-aware, and do not resend completed rows | `apps/gas/tests/referrer-admin.test.ts` | Real mailbox rendering and reply handling | Checkpoint B and E |
| Public intake validation | Submission schema, normalization, formula sanitization, and anti-bot controls are enforced | `packages/shared/tests/submission-schema.test.ts`, `apps/web/tests/referral-form.test.tsx`, `apps/web/tests/submission-route.validation.test.ts`, `apps/web/tests/request-guards.test.ts` | Visual review on current desktop and mobile browsers | Checkpoint C and E |
| Token rejection and policy | Unknown tokens are rejected; duplicate and throttle checks cover email, phone, address, and household | `apps/web/tests/intake-policy.test.ts`, `apps/gas/tests/record-submission.policy.test.ts` | One live-like accepted submission only | Checkpoint C |
| Private writer integrity | Canonical writes happen only through the private writer with signature verification, replay protection, and lock-backed idempotency | `apps/web/tests/private-append-auth.test.ts`, `apps/gas/tests/private-writer-auth.test.ts`, `apps/gas/tests/submission-ledger.test.ts`, `apps/gas/tests/record-submission.replay.test.ts`, `apps/gas/tests/record-submission.concurrency.test.ts` | None | Checkpoint C |
| Confirmation delivery | Accepted non-throttled rows queue `Pending` confirmation and send later via internal batch | `apps/gas/tests/pending-confirmations.test.ts`, `tests/integration/submission-flow.test.ts` | One live-like preview or staging walkthrough | Checkpoint C and E |
| Log integrity | Logs are append-only and include required audit fields | `packages/shared/tests/log-schema.test.ts`, `tests/integration/submission-flow.test.ts` | None | Checkpoint C and E |
| Log privacy | Logs do not copy unnecessary referrer/prospect PII; web runtime logs are redacted | `packages/shared/tests/log-privacy.test.ts`, `apps/web/tests/runtime-log-redaction.test.ts` | Preview environment log spot-check | Checkpoint C and E |
| Derived reporting | Leaderboard and funnel metrics are derived from source records, not hidden spreadsheet logic | `apps/gas/tests/reporting-refresh.test.ts`, `apps/gas/tests/status-event-audit.test.ts` | One seeded real-workbook walkthrough | Checkpoint D |
| Prospect operations | Manual attribution, controlled status transitions, suspicious-review handling, and lifecycle audit events are enforced | `apps/gas/tests/manual-attribution.test.ts`, `apps/gas/tests/status-transitions.test.ts`, `apps/gas/tests/status-event-audit.test.ts`, `apps/gas/tests/prospect-ops.test.ts` | One seeded real-workbook walkthrough | Checkpoint D |
| Backup and restore | Data workbook, admin workbook, and QR assets are covered by backup manifests and restore-readiness checks | `apps/gas/tests/backups.test.ts`, `tests/integration/backup-restore-readiness.test.ts` | One non-production restore dry run or documented walkthrough | Checkpoint A and E |
| Release smoke | Health checks and synthetic submissions succeed in the target environment | `tests/smoke/post-deploy-smoke.test.ts` | None | Checkpoint E |
| DNS and sender readiness | TLS, custom domain, SPF, DKIM, and DMARC are ready before launch | None by default | Required manual release check | Checkpoint E |
| Live inbox behavior | Inbox placement, reply-to behavior, and branded rendering work in real mailboxes | None by default | Required manual release check | Checkpoint E |
| Live UAT | One real-user style end-to-end referral flow works in the target environment | Smoke tests plus `tests/integration/submission-flow.test.ts` provide most coverage | Required manual release check | Checkpoint E |
| Rollback and operator readiness | Rollback steps, access, suspicious-review controls, and runbooks are current | Runbook review plus backup readiness tests | Required manual release check | Checkpoint E |
| Optional snapshot-backed route UX | Any enabled referrer-index snapshot remains PII-free, versioned, and non-authoritative | `apps/gas/tests/snapshot-publication.test.ts`, contract tests in shared/web suites | None beyond preview spot-check | Checkpoint A and C if enabled |
| Optional click tracking | Any enabled click tracking remains non-blocking and separate from canonical writes | `apps/web/tests/referral-click.test.ts`, lifecycle audit tests | None by default | Checkpoint C and D if enabled |
