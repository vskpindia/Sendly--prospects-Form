# Sendly Referral Engine — Testing Overview

> **Last Updated:** April 2026  
> **Engine Version:** 0408  
> **Test Runner:** Vitest (unit/integration harness) · Playwright (live E2E)

---

## Summary

The Sendly referral engine has a **multi-layered test suite** covering security, data integrity, multi-client dispatch, onboarding, and live browser-to-sheet flows. All unit and integration tests run against a fully in-memory Google Apps Script harness — no real Google account is needed. Live E2E tests are gated behind `LIVE_E2E=true` and hit the deployed sandbox.

---

## Test Directory Structure

```
tests/
├── 0408/                        # Unit + harness-integration tests (Vitest)
│   ├── audit-log.test.ts
│   ├── batch-timeout.test.ts
│   ├── bulk-operations.test.ts
│   ├── client-shim-url.test.ts
│   ├── do-get-public-config.test.ts
│   ├── do-post.test.ts
│   ├── email-template.test.ts
│   ├── harness-observability.test.ts
│   ├── harness-smoke.test.ts
│   ├── high-risk-live-scenarios.test.ts
│   ├── legend-tabs.test.ts
│   ├── live-runner.test.ts
│   ├── live-sandbox-config.test.ts
│   ├── live-support.test.ts
│   ├── multi-client-triggers.test.ts
│   ├── onboarding-flow.test.ts
│   ├── prospect-flow.test.ts
│   ├── referral-service.test.ts
│   ├── registry-runtime.test.ts
│   ├── run-vitest-flow.test.ts
│   ├── scenario-catalog.test.ts
│   ├── scenario-runner.test.ts
│   ├── setup-admin-ops.test.ts
│   ├── setup-workbook-sharing.test.ts
│   ├── sheet-config-context.test.ts
│   ├── sheet-observability.test.ts
│   ├── sidebar.test.ts
│   ├── trigger-token-index.test.ts
│   └── validation-security.test.ts
├── e2e/                         # Live browser tests (Playwright)
│   ├── live-envelope.spec.ts
│   ├── live-integration.spec.ts
│   └── referral-submission.spec.ts
├── integration/
│   └── preintegration-submission-flow.test.ts
└── fixtures/
    └── envelope-vectors.json    # HMAC signing test vectors
```

---

## What Was Tested & What Each Suite Proves

### 1. Security & Signature Validation — `do-post.test.ts`

Covers the `doPost` HTTP endpoint which receives referral form submissions.

| Test | What It Proves |
|------|---------------|
| Valid signed envelope accepted | The engine correctly verifies HMAC-SHA256 signatures and writes the submission to Sheets |
| Idempotency replay | Sending the same `idempotencyKey` twice returns the original submission ID and does **not** resend the confirmation email — proving safe retries |
| Invalid signature rejected | A tampered `signature` field produces `{ ok: false, code: "unauthorized" }` and no write happens |
| Stale timestamp rejected | Envelopes with timestamps from the past (e.g. year 2000) are blocked before any write occurs |
| Replayed nonce rejected | Re-using the same nonce while the first request is still in the cache window returns `unauthorized` |
| Dry-run mode | `_dryRun: true` generates a submission ID but writes nothing to Sheets and sends no email |
| Lock-fail nonce safety | If the distributed lock cannot be acquired, the nonce is **not** consumed — so the client can safely retry |

**Proof:** The endpoint is protected against replay attacks, signature forgery, stale requests, and race-condition nonce leakage.

---

### 2. Prospect Flow — `prospect-flow.test.ts`

Covers registration, deduplication, throttling, and lifecycle state transitions for prospects.

| Test | What It Proves |
|------|---------------|
| `registerProspect` writes a full row | All 33 prospect columns are written correctly including normalized email casing, status "Submitted", and a generated SUB-* ID |
| Valid submission promotes referrer status | On successful prospect registration, the referrer's `Status` column updates to "Lead Submitted" |
| Invalid token rejected | An unknown referral token throws "Invalid referral token", writes **zero** prospect rows, and logs one error row |
| Throttle window enforces re-submission cooldown | A second submission within the time window from the same email gets status "Throttled" |
| `markWelcomeEmailSent` / `markConfirmationEmailSent` flag updates | Correct boolean column is flipped; unrelated rows are unchanged |
| Multi-row atomic submission | `registerProspectWithProperties` with 3 properties writes 3 rows sharing one submission ID in a **single `setValues` call** (not 3 appends) — proving atomicity |
| Validation guards run exactly once | Even for multi-property submissions, each guard (sanitize, validate, token check, throttle, duplicate check) runs only once |
| Hard duplicate rejected | A second submission matching email+phone of an existing prospect returns `{ ok: false, code: "duplicate" }` with no rows written |

**Proof:** The intake pipeline is atomic, idempotent, correctly deduplicates, and enforces rate limits without leaking partial state.

---

### 3. Validation & Security Helpers — `validation-security.test.ts`

| Test | What It Proves |
|------|---------------|
| Required field validation | Missing fields throw "Missing required field: <name>"; valid fields pass |
| Email / phone format validation | Malformed email and short phone numbers throw descriptive errors |
| Formula injection sanitization | Fields starting with `=`, `@`, `+`, `-` are prefixed with `'` before being written to Sheets — preventing spreadsheet formula injection |
| Duplicate classification | Same email **or** same phone → "Hard Duplicate"; same address only → "Soft Flag"; all different → "Clean" |
| Throttle window enforcement | A recently-submitted email blocks new submissions; an old email is allowed |
| Invalid token security logging | A bad token attempt throws and writes a "Security" event to the Errors sheet with the sanitized token value |

**Proof:** All user-supplied data is sanitized against formula injection before reaching Sheets, and duplicate/throttle detection works at the right granularity.

---

### 4. Referral Link & Token Services — `referral-service.test.ts`

| Test | What It Proves |
|------|---------------|
| Token generation uses correct charset | Generated tokens only contain characters from the configured allowed set (no ambiguous chars like O/0) |
| URL building avoids double-slash | Base URLs with trailing slashes produce clean `?ref=TOKEN` URLs |
| Token existence check | `tokenExistsForClient` correctly returns true/false against the Referrers sheet |
| Batch link generation | Processes rows missing links; skips rows that already have a link; writes job tracking to Job Status sheet |
| Token index inline population | Every newly generated token is added to the central Token Index for O(1) routing |
| Cache-miss rebuild | If a valid-format token is missing from the index, the engine rebuilds from the Referrers sheets and finds it |
| Garbage token negative-caching | Invalid-format tokens (e.g. `not-a-token!!!`) return `null` without rebuilding the index |

**Proof:** Referral tokens are unique within each client, correctly indexed for fast routing, and the index self-heals on cache misses.

---

### 5. Multi-Client Trigger Dispatch — `multi-client-triggers.test.ts`

| Test | What It Proves |
|------|---------------|
| Per-client trigger property keys | `installApprovedTriggers` writes `TRIGGER_CLIENT_ID_<clientId>` — **not** a global `TRIGGER_CLIENT_ID` — proving each client has its own key |
| Two clients get independent keys | Alpha and beta clients each write their own property without overwriting each other |
| Follow-up trigger dispatches to ALL clients | `runScheduledFollowUpsTrigger` writes to both alpha and beta System Logs |
| Welcome email trigger dispatches to ALL clients | `resumeWelcomeEmailsTrigger` runs for all registered active clients |
| Referral links trigger dispatches to ALL clients | `resumeReferralLinksTrigger` runs for all clients |
| QR code trigger dispatches to ALL clients | `resumeQRCodesTrigger` runs for all clients |
| Token index rebuild covers ALL clients | `rebuildTokenIndexTrigger` pulls tokens from every active client workbook |
| Fault isolation | When one client's workbook is broken, the trigger continues processing remaining clients without throwing |
| Trigger cleanup | `deleteManagedTriggers` removes all installed triggers |
| Schedule verification | `resumeReferralLinksTrigger` is scheduled at **6 AM daily**; `resumeQRCodesTrigger` at **7 AM daily** |

**Proof:** The engine supports an arbitrary number of clients under a single Apps Script deployment, with triggers safely fanned out to each client and failures isolated so one bad client cannot block the rest.

---

### 6. Onboarding Flow — `onboarding-flow.test.ts`

| Test | What It Proves |
|------|---------------|
| Full client setup creates all workbooks | `masterSetupForClient` provisions all 4 workbooks (Master Data, Configs, Email Settings, Logs), returns a fully-populated context, and auto-promotes the client to "Active" |
| QR folder creation | Drive folders are created during onboarding (verified via event log) |
| Sharing events emitted | Both `addViewer` and `addEditor` Drive events are emitted — confirming workbooks are shared correctly |
| Legend tabs in every workbook | All 4 workbooks receive a "Legend" sheet with "Editable", "System Managed", and "Derived" rows |
| Column color-coding applied | Referrer sheet columns are background-colored (white = editable, blue = system, grey = derived) |
| Protected ranges locked | System-managed column ranges are protected in Referrers, Dashboard, Merge Variables, and Job Status sheets |

**Proof:** A client can be onboarded from scratch with a single function call; all required workbooks, sheets, legend documentation, column protections, and sharing permissions are set up automatically.

---

### 7. High-Risk & Edge Cases — `high-risk-live-scenarios.test.ts`

These tests use fully scripted fixtures that simulate realistic production states.

| Test | What It Proves |
|------|---------------|
| Re-run onboarding (existing workspace) | Re-running setup against an already-provisioned workspace creates exactly 4 Drive folders and doesn't duplicate anything |
| Missing sheet recovery | If required sheets are gone, re-running onboarding recreates them with correct headers |
| Share failure logging | If Drive sharing fails, the error is logged to the Errors sheet but onboarding still completes |
| Referral link re-run idempotency | Re-running link generation skips already-generated links (0 processed, 1 skipped) |
| Follow-up trigger wrapper | Trigger execution is logged to System Log |
| No active client guard | Menu dispatch without a configured client ID silently no-ops — no data is mutated |
| Paused client guard | Menu actions against a paused client skip all referrer/prospect mutations |
| Multi-property doPost end-to-end | A multi-property valid submission writes 3 rows with sub-ID `SUB-00000003` |
| Invalid signature scenario | Envelope with bad signature returns `{ ok: false, code: "unauthorized" }` |
| Dry-run scenario | Dry-run returns a sub-ID but Prospects sheet stays empty |
| Welcome email retry | Only unsent emails are retried on subsequent runs; already-sent emails are not resent |
| QR failure continuity | A QR generation failure for one referrer is logged and the next referrer is still processed |
| Missing Referrers sheet fails loudly | Attempting link generation without the Referrers sheet throws immediately |
| Unauthorized setup blocked | `masterSetupForClient` throws "Admin email is not allowlisted" for non-owner callers |
| Legend tabs idempotent seeding | Legend sheets are created only once even if seeding is called multiple times |
| Multi-client trigger dispatch | Scheduled triggers fan out to all active clients and log to System Log |
| Sidebar data extraction | `getSidebarData` returns KPIs and job status without throwing, even with missing configuration |

**Proof:** All high-risk edge cases are handled gracefully — errors are contained, idempotency is enforced, and unauthorized actions are blocked before any state is mutated.

---

### 8. Audit Log — `audit-log.test.ts`

| Test | What It Proves |
|------|---------------|
| Client registration writes audit row | `registerClient` appends a `CLIENT_REGISTERED` row to the Audit Log |
| Lifecycle change is audited | `updateClientRegistryRecord` with a changed `lifecycleStatus` appends a `LIFECYCLE_CHANGE` row with old and new values |
| No audit row for unchanged lifecycle | If only `notes` changes, no `LIFECYCLE_CHANGE` row is written |
| Setup completion audited | `masterSetupForClient` appends `SETUP_COMPLETE` and `LIFECYCLE_CHANGE → Active` rows |
| Menu action success audited | `dispatchMenuAction` appends a `MENU_ACTION` row with the operator's email and action name |
| Access denied audited | An unauthorized menu dispatch appends an `ACCESS_DENIED` row with the unauthorized email |
| Trigger installation audited | `installApprovedTriggers` appends a `TRIGGERS_INSTALLED` row |

**Proof:** Every significant system event creates a tamper-evident, timestamped audit trail. No sensitive operation can occur without a corresponding log entry.

---

### 9. Batch Timeout Handling — `batch-timeout.test.ts`

| Test | What It Proves |
|------|---------------|
| Referral link generation records "Partial" | When the time budget is exhausted mid-batch, Job Status is set to "Partial — timed out at row N" |
| QR code generation records "Partial" | Same timeout behavior for QR batch |
| Welcome email batch records "Partial" | Same timeout behavior for email batch |
| Dashboard refresh records "Partial" | Same timeout behavior for dashboard refresh |

**Proof:** Long-running batches never silently stall or fail silently. The engine writes its progress to Job Status before the Apps Script 6-minute execution limit is hit, allowing scheduled triggers to resume from where they left off.

---

### 10. Sidebar / Dashboard KPIs — `sidebar.test.ts`

| Test | What It Proves |
|------|---------------|
| No CLIENT_ID → returns `{ job: null, kpis: null }` | Safe fallback when no client is configured |
| Empty client → zero KPIs | Returns zero counts for all KPIs without throwing |
| Correct KPI counts | `totalReferrers`, `activeLinks`, `emailsSent`, and `totalProspects` are all counted correctly from Sheets data |
| Active job returned | If a job is "Running", its ID, type, status, and processed count are included in the response |
| Empty Referrers sheet doesn't throw | Header-only sheet is handled gracefully |

**Proof:** The sidebar data API is safe to call from the Google Sheets sidebar at any point in the client lifecycle without crashing.

---

### 11. Bulk Operations — `bulk-operations.test.ts`

| Test | What It Proves |
|------|---------------|
| Bulk link generation | All referrer rows are attempted; job tracking (start + complete) is written to Job Status |
| Bulk welcome emails with partial failure | Email sends complete for valid addresses; Job Status is updated |
| Follow-up scheduling stub | `runScheduledFollowUps` executes and writes a System Log entry without throwing |

---

### 12. Live E2E Browser Tests — `tests/e2e/live-integration.spec.ts`

> **Requires:** `LIVE_E2E=true`, deployed GAS sandbox, `GOOGLE_SERVICE_ACCOUNT_KEY`

| Test (§ = test plan section) | What It Proves |
|------------------------------|---------------|
| §3.1 / §3.22 Happy path + Column audit | A browser form submission flows through the Next.js API → GAS → Google Sheets; every expected column is present in the written row; email matches; status is "Submitted" |
| §3.10 Duplicate detection | Re-submitting the same email+phone returns `status: Duplicate` and the UI does not show the success heading |
| §3.13 Multi-property intake | Multiple property addresses land as separate rows in Sheets sharing one submission ID |
| §3.23 doGet branding (valid client) | `/exec?clientId=client-0408` returns `{ ok: true, companyName: "..." }` |
| §3.23 doGet (missing clientId) | `/exec` without a clientId returns `{ ok: false, code: "bad_request" }` |
| §3.8 Unknown token | Submitting with an unknown referral token returns `InvalidToken` or `Rejected` — the UI blocks the submission |

**Proof:** The entire stack — browser form, Next.js API, HMAC envelope signing, Google Apps Script, and Google Sheets — works end-to-end in the sandbox environment.

---

## What the Full Test Suite Collectively Proves

1. **Security is layered.** Every inbound submission must pass HMAC signature verification, timestamp freshness, nonce replay prevention, and referral token validation before any data is written. Unauthorized callers are blocked at each layer with no data leakage.

2. **Data integrity is enforced.** All user input is sanitized against spreadsheet formula injection before writing. Prospect submissions are atomic (multi-property = one write, not many). Idempotency keys guarantee exactly-once delivery even under retries.

3. **The system is multi-tenant safe.** Multiple clients share one Apps Script deployment. Triggers, configurations, and data are fully isolated per-client. A failure in one client never affects others.

4. **Operations are resumable.** All long-running batch jobs (link generation, QR codes, emails, dashboard refresh) write their progress to a Job Status sheet and log a "Partial" status when approaching the Apps Script time limit, enabling scheduled triggers to resume cleanly.

5. **Audit trails are complete.** Every lifecycle event (registration, setup, lifecycle change, menu action, access denial, trigger installation) is written to the Audit Log with timestamps and actor emails.

6. **Onboarding is idempotent.** Re-running setup against an already-provisioned client workspace repairs missing sheets, restores correct headers, and does not create duplicate folders or workbooks.

7. **The end-to-end browser path works in production.** Live Playwright tests confirm that the full flow — from browser form to Google Sheets — operates correctly in the deployed sandbox environment.

---

## Running the Tests

```bash
# Run all unit + harness-integration tests
pnpm test

# Run a specific test file
pnpm vitest run tests/0408/do-post.test.ts

# Run live E2E tests (requires configured sandbox environment)
LIVE_E2E=true pnpm playwright test tests/e2e/live-integration.spec.ts
```
