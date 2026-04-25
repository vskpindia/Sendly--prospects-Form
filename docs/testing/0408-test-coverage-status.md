# 0408 Test Coverage Status

Last updated: 2026-04-10

## Bottom line

The `tests/0408` stack gives moderate confidence that the main `0408` workflows work and that several important non-happy-paths are handled.

It does **not** prove that the system works perfectly, that all edge cases are covered, or that the live Google Apps Script behavior fully matches production.

## What the tests currently verify

### Core business flows

- Prospect intake can register a valid submission and write the expected row shape.
- Referral-link generation can populate tokens, secure IDs, links, and status fields.
- Onboarding/setup can provision folders, workbooks, headers, defaults, and registry updates.
- Welcome-email and template-rendering flows execute through the harness.
- Trigger installation, wrapper routing, registry access, config reads/writes, and runtime helpers are exercised.
- Harness artifact export, workbook snapshots, diffs, event tracing, and scenario execution are exercised.

### Important non-happy paths and edge cases covered

- Invalid referral token rejection.
- Throttled repeat submission handling.
- Duplicate-prospect and soft-flag checks.
- Unauthorized admin menu access.
- Partial-failure welcome-email batch behavior.
- Referral-link rerun behavior that skips rows already generated.
- Welcome-email rerun behavior that retries only unsent rows.
- QR generation partial failure that logs an error and continues later rows.
- Missing-sheet behavior for referral-link generation in the local harness.
- Unauthorized setup attempts blocked before workspace creation.
- No-active-client menu dispatch handled as a no-op in the local harness.

### Known live-harnessed flows proven in this session

- `submission.valid-clean`: PASS in the real GAS sandbox.
- `referral.rerun-single-link-generation`: PASS in the real GAS sandbox.

## What is only partially covered

- Email sending is covered more as flow behavior than as full Gmail production behavior.
- Bulk operations are covered for representative cases, not for large batches, quota pressure, or long-running retries.
- Trigger behavior is covered for installation and wrapper entrypoints, not for long-lived scheduled behavior over time.
- Live GAS testing exists, but only for selected scenarios and a shared sandbox workbook/project.
- Coverage reporting for `0408/*.js` is scoped, but raw V8 percentages are not trustworthy because the Apps Script runtime is executed through `vm.runInContext`.

## What is not proven by the current tests

- Full production parity.
- Exhaustive input permutation coverage.
- Concurrency and race conditions.
- Real quota exhaustion behavior across Gmail, Drive, and Apps Script limits.
- Network flakiness and retry/idempotency across external failures.
- Long-running trigger behavior across days/weeks.
- Complete recovery behavior after partial writes or corrupted workbook state.
- Every authorization, permission, and config-drift failure mode.

## Current known defects exposed by tests

These are already intentionally exposed by the local suite and still fail in `tests/0408`:

- `sanitizeWorkspaceName_` preserves repeated spaces after sanitization.
- `calculateSummaryMetrics` reports `activeLinks: 0` for an active referrer.

## Current live GAS limitations exposed by the new scenarios

The new scenarios surfaced several problems in the live test-support path itself. These are important because they limit how much confidence the live suite can provide today.

### Live runner / TestSupport limitations

- `admin.no-active-client-menu` currently fails during live reset/export because `testExportWorkbookState()` requires a current client context and the fixture deliberately clears `CLIENT_ID`.
- `referral.missing-referrers-sheet` currently fails in the live reset path before the business function runs. The fixture removes `Referrers`, but the reset logic assumes required sheets already exist before calling `seedHeaders_`.
- The malformed-sheet live scenario can poison the shared sandbox workbook by removing real sheets, which then requires manual repair before later scenarios can run.

### Live app-behavior failures currently exposed

- `onboarding.rerun-existing-workspace` currently fails live with `Client not found in registry: client-0408` during execution-context validation.
- `trigger.follow-up-wrapper` currently fails live with `Client not found: client-0408` when resolving `TRIGGER_CLIENT_ID` to a client context.

## Current verification snapshot

### Local suite

- `npm test -- tests/0408`: PASS except for the 2 intentional defect probes listed above.

### New live scenario results from this session

- PASS: `submission.valid-clean`
- PASS: `referral.rerun-single-link-generation`
- FAIL: `onboarding.rerun-existing-workspace`
- FAIL: `trigger.follow-up-wrapper`
- FAIL: `referral.missing-referrers-sheet`
- FAIL: `admin.no-active-client-menu`

## Recommended next work

- Fix live `TestSupport` reset/export so scenarios can run even when `CLIENT_ID` is intentionally blank.
- Make live reset recreate required sheets before seeding, so destructive malformed-workbook scenarios are isolated and recoverable.
- Fix registry/context restoration for live onboarding-rerun and trigger-wrapper scenarios.
- After those live-support fixes, rerun the new scenarios and then update `docs/testing/0408-harness-sandbox.md` with the fresh live proof set.
- Fix the 2 existing defect probes and convert them from known-failing probes to passing regression tests.
