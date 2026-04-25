# 0408 Phase 1 Fixes — Implementation & Test Coverage

Tracks the three Phase 1 code fixes called out in `Sendly_Handoff_v3.docx.md`
section 3.5, the production code that satisfies them, and the test coverage
(harness + live sandbox) that locks the behavior in place.

All fixes follow TDD: failing tests landed first, then the implementation, then
re-runs to confirm green. The full `tests/0408` suite is at **147 passing / 2
failing**, where the 2 failures are the documented intentional defect probes in
`tests/0408/sheet-config-context.test.ts` (`sanitizeWorkspaceName_` and
`calculateSummaryMetrics`).

## Fix 1 — Auto-promote lifecycle to `Active` after onboarding

**Problem.** `masterSetupForClient` left the Client Registry row in
`Ready for Onboarding`, so menu actions (which require `Active`) failed
immediately after onboarding until an operator hand-edited the Registry.

**Code.** `0408/Setup.js`

After `verifySetupForClient_` succeeds, the function now calls
`updateClientRegistryRecord(clientId, { lifecycleStatus: 'Active', lastActivity })`
and re-fetches the client context so the returned object reflects the new
state. A `SETUP_COMPLETE` audit row is also written.
`updateClientRegistryRecord` emits the `LIFECYCLE_CHANGE` audit row
automatically (see Fix 3).

**Tests.**

- Harness: `tests/0408/onboarding-flow.test.ts` asserts the post-setup
  `clientContext.lifecycleStatus === "Active"`.
- Harness: `tests/0408/audit-log.test.ts` asserts both `SETUP_COMPLETE` and
  `LIFECYCLE_CHANGE` rows land in the Master Registry Audit Log.
- Live sandbox: existing `onboarding.full-client-setup` scenario runs the real
  `masterSetupForClient` against the sandbox.

## Fix 2 — Pass `Partial` status on batch timeout

**Problem.** The three batch functions (`generateReferralLinksForClient`,
`generateQRCodesForClient`, `sendWelcomeEmailsForClient`) marked the job
`Complete` when the 6-minute time guard fired, masking incomplete runs.

**Code.**

- `0408/JobService.js` — `completeJob` accepts an optional `status` parameter
  (defaults to `Complete`).
- `0408/Utils.js` — new `getBatchTimeBudgetMs_()` test seam reads
  `BATCH_TIME_BUDGET_MS` from script properties (default `270000`). A negative
  value forces the guard to fire on the first iteration, which lets tests
  exercise the partial path without mocking `Date`.
- `0408/ReferralService.js`, `0408/QRService.js`, `0408/LogService.js` — each
  batch function now tracks `partial`/`partialRow`, uses `getBatchTimeBudgetMs_()`
  for the budget, and on timeout calls
  `completeJob(..., 'Partial — timed out at row N. ...', 'Partial')` plus a
  `logSystemEvent(... status: 'Partial' ...)`.

`sendWelcomeEmailsForClient` distinguishes timeout vs. quota-exhausted via
`finalStatus`/`finalNotes`; both end up as `Partial` in Job Status.

**Tests.**

- Harness: `tests/0408/batch-timeout.test.ts` (3 tests) seeds referrer rows,
  sets `BATCH_TIME_BUDGET_MS=-1`, calls each batch function, and asserts the
  latest Job Status row has `Status='Partial'` and notes matching
  `/Partial — timed out at row/`.
- Live sandbox: 3 new scenarios pinned in `0408/TestSupport.js`:
  - `referral.bulk-link-generation-partial-timeout`
  - `qr.bulk-partial-timeout`
  - `email.bulk-welcome-partial-timeout`

  Each fixture sets `scriptProperties: { BATCH_TIME_BUDGET_MS: "-1" }` so the
  guard fires on the first iteration. Their JSON twins live under
  `tests/0408/fixtures/{referral,qr,email}/`.

  `generateQRCodesForClient` was added to the `contextOnlyFunctions` whitelist
  in `TestSupport.js:invokeScenario_` so the live runner can invoke it.

  Run them against the real sandbox with:

  ```sh
  pnpm test:0408:live -- referral.bulk-link-generation-partial-timeout
  pnpm test:0408:live -- qr.bulk-partial-timeout
  pnpm test:0408:live -- email.bulk-welcome-partial-timeout
  ```

## Fix 3 — Wire `logRegistryAudit` call sites

**Problem.** `logRegistryAudit` existed in `RegistryService.js` but had zero
production call sites, so the Master Registry Audit Log was never populated.

**Code.** Six call sites now emit audit rows. All calls are wrapped in
`try/catch` so an audit-write failure can never break the underlying operation.

| Event              | Where it fires                                              |
| ------------------ | ----------------------------------------------------------- |
| `CLIENT_REGISTERED`| `RegistryService.js:registerClient` after the row append    |
| `LIFECYCLE_CHANGE` | `RegistryService.js:updateClientRegistryRecord` when status changes |
| `SETUP_COMPLETE`   | `Setup.js:masterSetupForClient` after auto-Active promotion |
| `MENU_ACTION`      | `Main.js:dispatchMenuAction` on the success path            |
| `ACCESS_DENIED`    | `Main.js:dispatchMenuAction` in the unauthorized catch path |
| `TRIGGERS_INSTALLED` | `TriggerService.js:installApprovedTriggers` after install |

A small `getActiveUserEmail_()` helper was added to `RegistryService.js` to
safely resolve the current admin email for audit rows (returns `''` on failure).

**Tests.**

- Harness: `tests/0408/audit-log.test.ts` (7 tests) — one positive test per
  event type, plus a negative test confirming `updateClientRegistryRecord`
  does **not** emit `LIFECYCLE_CHANGE` when the lifecycle field is unchanged.
- Live sandbox: existing scenarios (`onboarding.full-client-setup`,
  `referral.bulk-link-generation`, `email.bulk-welcome-with-partial-failure`,
  `admin.unauthorized-menu`) exercise the wire-ups end-to-end on the sandbox.

## Fix 4 — Multi-Client Trigger Architecture

**Problem.** `TRIGGER_CLIENT_ID` was a single global script property, meaning scheduled triggers (like token index rebuild or follow-ups) were effectively single-client only. 

**Code.** `0408/TriggerService.js`
Refactored the trigger logic to use per-client script properties (`TRIGGER_CLIENT_ID_<clientId>`). When triggers run, they now dynamically discover active clients via the registry and dispatch safely to all registered clients, preventing failure cascading if one client throws.

**Tests.**
- Harness: `tests/0408/multi-client-triggers.test.ts` (7 tests) validates per-client property tracking, trigger dispatching to multiple active clients, and ensuring failure isolation.

## Fix 5 — Idempotent Legend Tab Seeding

**Problem.** Legend tabs were missing from onboarded (child) workbooks. This was a crucial pre-live usability and ownership requirement.

**Code.** `0408/Setup.js` 
Implemented `ensureLegendTabsForClient` to idempotently seed the "Legend" sheets and integrated it into `masterSetupForClient`. Now during client provisioning, all 4 workbooks securely generate protected Legend tabs with background colors applied.

**Tests.**
- Harness: `tests/0408/legend-tabs.test.ts` asserts proper tab creation. Extending `apps-script-harness.ts` was required to successfully snapshot background values and metadata protections within the fake unit test environment.

## Fix 6 — Sidebar UI Hardening 

**Problem.** The sidebar was implemented but lacked end-to-end validation for failing gracefully in empty/uninitialized conditions.

**Code.** `0408/Main.js`
Refactored `getSidebarData` to handle missing headers, completely empty sheets, and execution context retrieval failures gracefully without throwing unhandled exceptions to the front-end frame.

**Tests.**
- Harness: `tests/0408/sidebar.test.ts` verifies graceful fallbacks when sheets are empty or headers are missing.

## Regression test updates

Three pre-existing tests encoded the old (buggy) behavior and were updated to
match the new contract — none of these are weaker assertions, they account for
the new audit/lifecycle side effects:

- `tests/0408/registry-runtime.test.ts` — expects `auditRows.length === 3`
  (header + auto `CLIENT_REGISTERED` + manual `update`) instead of 2.
- `tests/0408/setup-admin-ops.test.ts` — the unauthorized-menu scenario allows
  diffs on the `Audit Log` sheet (where `ACCESS_DENIED` lands) but still
  forbids diffs on every other sheet.
- `tests/0408/live-support.test.ts` — the unauthorized-menu fixture now
  expects at least one `appendRow` event on the `Audit Log` sheet instead of
  an empty event trace.

## Files touched

Production:

- `0408/Main.js`
- `0408/Setup.js`
- `0408/RegistryService.js`
- `0408/JobService.js`
- `0408/ReferralService.js`
- `0408/QRService.js`
- `0408/LogService.js`
- `0408/TriggerService.js`
- `0408/Utils.js`
- `0408/TestSupport.js` (new fixtures + scenarios + `generateQRCodesForClient`
  in `contextOnlyFunctions`)

Tests / fixtures:

- `tests/0408/audit-log.test.ts` (new)
- `tests/0408/batch-timeout.test.ts` (new)
- `tests/0408/onboarding-flow.test.ts` (updated)
- `tests/0408/registry-runtime.test.ts` (updated)
- `tests/0408/setup-admin-ops.test.ts` (updated)
- `tests/0408/live-support.test.ts` (updated)
- `tests/0408/multi-client-triggers.test.ts` (updated)
- `tests/0408/legend-tabs.test.ts` (updated)
- `tests/0408/sidebar.test.ts` (updated)
- `tests/0408/helpers/apps-script-harness.ts` (updated)
- `tests/0408/helpers/sheet-snapshot.ts` (updated)
- `tests/0408/fixtures/referral/bulk-link-generation-partial-timeout.json` (new)
- `tests/0408/fixtures/qr/bulk-partial-timeout.json` (new)
- `tests/0408/fixtures/email/bulk-welcome-partial-timeout.json` (new)
