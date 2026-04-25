# 0408 Test Coverage Improvements — Design

**Date:** 2026-04-10
**Goal:** Close the 7 test coverage gaps identified in the harness verification, covering ~30 previously untested functions with both harness and live sandbox scenarios.

## Context

The harness + sandbox infrastructure is complete (Tasks 1-10). 93 functions are tested directly via the harness. 76 are not, but most are trivial internal helpers or sheet getters. The meaningful untested business logic falls into 5 areas: onboarding, bulk operations, template rendering, follow-up scheduling, and negative live scenarios.

## New Scenarios

| Scenario | Category | Key functions covered |
|---|---|---|
| `onboarding.full-client-setup` | Onboarding | `masterSetupForClient`, `provisionClientWorkspaceForClient`, `createOrVerifyWorkbook_`, `findOrCreateFolder_` |
| `submission.follow-up-scheduling` | Email | `runScheduledFollowUps`, `runScheduledFollowUpsTrigger` |
| `referral.bulk-link-generation` | Referral | `generateReferralLinksForClient`, `generateReferralLinks`, `generateQRCodes`, `getCategoryQRFolder`, `moveFileToFolder_` |
| `email.bulk-welcome-with-partial-failure` | Email | `sendWelcomeEmails`, `sendWelcomeEmailsForClient`, `startJob`, partial failure handling |
| `email.template-rendering` | Email | `renderTemplate`, `getBrandSettings`, merge variable edge cases |

All 5 run as both harness tests and live sandbox scenarios.

Additionally, 2 existing scenarios (`submission.invalid-token`, `submission.throttled-repeat`) will be run live for the first time.

## Architecture

No new infrastructure. Extends the existing catalog, fixtures, harness, and live runner.

### New files

- `tests/0408/scenarios/onboarding-scenarios.ts`
- `tests/0408/scenarios/email-scenarios.ts`
- `tests/0408/fixtures/onboarding/full-client-setup.json`
- `tests/0408/fixtures/email/bulk-welcome.json`
- `tests/0408/fixtures/email/template-rendering.json`
- `tests/0408/fixtures/referral/bulk-link-generation.json`
- `tests/0408/fixtures/submission/follow-up-scheduling.json`
- `tests/0408/onboarding-flow.test.ts`
- `tests/0408/bulk-operations.test.ts`
- `tests/0408/email-template.test.ts`

### Modified files

- `tests/0408/scenarios/submission-scenarios.ts` — add follow-up scenario
- `0408/TestSupport.js` — add fixture records and scenario entries for the 5 new scenarios
- `scripts/testing/live-sandbox.config.json` — add `driveFolderId`

## Scenario Details

### `onboarding.full-client-setup`

Calls `masterSetupForClient` with a new client ID. Verifies Drive folder creation, 4 workbook creation (master data, configs, email settings, logs), header/default seeding, registry registration, and runtime property setting. Live run creates real Drive assets in the sandbox folder.

### `submission.follow-up-scheduling`

Seeds a prospect with a submission timestamp several days in the past. Calls `runScheduledFollowUps`. Verifies follow-up 1 is sent after the configured day threshold, marks the sheet flag, and skips already-sent prospects. Uses harness clock control for time-dependent logic.

### `referral.bulk-link-generation`

Seeds 3+ referrer rows without referral links. Calls `generateReferralLinksForClient`. Verifies each referrer gets a token, secure ID, referral URL, and QR Drive file. Verifies job lifecycle (start, progress, complete) and batch size limiting.

### `email.bulk-welcome-with-partial-failure`

Seeds 3 referrer rows, one with an invalid email. Calls `sendWelcomeEmails`. Verifies 2 succeed with `Welcome Email Sent` = true, 1 fails and is logged to the Errors sheet. Verifies job status reflects partial completion.

### `email.template-rendering`

Tests `renderTemplate` with complete, missing, and extra merge variables. Tests `getBrandSettings` integration. Verifies the full email payload shape from `buildEmailPayload` with real template data from the fixtures.

## Outcome

- Harness function coverage: ~93 -> ~123 direct calls
- Live scenario count: 2 -> 9
- All 7 identified coverage gaps addressed
- No new test infrastructure required
