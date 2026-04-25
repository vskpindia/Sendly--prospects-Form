# Sendly Referral Engine — Development Progress Report

**Period:** April 10, 2026 → April 13, 2026
**Commits:** 24 | **Files Changed:** 179 | **Lines Added:** ~23,000 | **Lines Removed:** ~2,000

---

## 1. Executive Summary

Over the past three days, we delivered a major engineering effort that transformed the Sendly Referral Engine from a core-functional system into a **production-hardened, security-audited, and comprehensively tested** platform. The work spans four critical areas:

| Area | What Changed | Business Impact |
|:-----|:-------------|:----------------|
| 🔒 **Security** | HMAC-signed API endpoints, constant-time signature comparison, nonce replay protection, test-secret runtime guards | Your clients' data is protected against forgery, replay attacks, and unauthorized access |
| 🏗️ **Core Features** | Multi-property intake, Token Index, multi-client triggers, Legend tabs, sidebar KPI hardening | The engine now supports real-world complexity — multiple properties per submission, multiple clients running simultaneously |
| 🖥️ **Client Portal** | Client API Service, auto-deployed Client Shim with branded sidebar, one-click menu actions | Clients get their own self-service menu — no need to touch the engine or ask for help |
| ✅ **Testing** | 50+ new test files, 30+ test fixtures, live sandbox validation, end-to-end integration tests | Every critical path is automatically verified before deployment — catch bugs before they reach production |
| 📋 **Operations** | Audit logging wired to all lifecycle events, batch timeout status fixed, auto-Active on onboarding | The system is self-documenting — every action leaves an audit trail for compliance and debugging |

---

## 2. Security Hardening

### 2.1 HMAC-Signed API Endpoint (`doPost`)

**What:** Built a brand-new secure intake endpoint that accepts submissions from the public-facing referral form.

**How it protects you:**
- Every incoming request carries an **HMAC-SHA256 signature** computed from a shared secret — unsigned or tampered requests are rejected instantly
- **Constant-time signature comparison** (`constantTimeEquals_`) prevents timing-based attacks where an attacker could guess the secret one character at a time
- **Nonce replay protection** — each request includes a one-time-use nonce stored in cache; if an attacker tries to replay a captured request, it is rejected
- **Timestamp skew validation** — requests older than 5 minutes are rejected, preventing stale captured requests from being reused

### 2.2 Per-Client doGet Authentication

**What:** The public `doGet` config endpoint now requires a per-client HMAC token.

**How it protects you:**
- Without the correct token, attackers cannot enumerate your client list or discover configuration details
- Each client has a unique token derived from their Client ID + the signing secret
- Masks internal error details — attackers see generic messages, not stack traces

### 2.3 Test Signing Secret Runtime Guard

**What:** Added a runtime check that refuses to use the test signing secret (`sendly-phase-c-test-secret`) in any non-sandbox environment.

**How it protects you:**
- Prevents accidental deployment to production with test credentials
- Acts as a safety net even if configuration is copied incorrectly between environments

### 2.4 Execution API Access Restriction

**What:** The `runScenario` test function now validates that only the owner/admin email can execute it.

**How it protects you:**
- Prevents unauthorized users from running internal test scenarios against your live data

---

## 3. Core Engine Features

### 3.1 Multi-Property Intake (`registerProspectWithProperties`)

**What:** Submissions can now include **multiple property addresses** in a single form submission.

**How it helps:**
- A prospect protesting multiple properties fills out one form, not three
- Each property generates its own row in the Prospects sheet with a shared Submission ID and a Property Index (1, 2, 3…)
- The primary property is flagged as `Is Primary Protest = true`
- Dashboard counts are **deduplicated** — a 3-property submission counts as 1 unique submission, not 3

### 3.2 Token Index for O(1) Lookups

**What:** Built a centralized Token Index sheet in the Master Registry that maps every referral token to its client and workbook.

**How it helps:**
- When a prospect submits via a referral link, the system instantly looks up which client the token belongs to — no more scanning every client's workbook
- Includes a **CacheService layer** for sub-second repeated lookups
- **Negative caching** for garbage tokens — invalid tokens are remembered for 5 minutes so repeated brute-force attempts don't slow down the system
- **Self-healing rebuild** — if the cache is empty or stale, the index rebuilds itself automatically from the source sheets

### 3.3 Multi-Client Trigger Dispatch

**What:** Rewrote the trigger system to support **all clients simultaneously**, not just the last-onboarded client.

**How it helps:**
- Previously, onboarding a second client would overwrite `TRIGGER_CLIENT_ID`, meaning only the newest client received scheduled jobs (referral link generation, QR codes, welcome emails)
- Now each client gets its own `TRIGGER_CLIENT_ID_{clientId}` property
- Scheduled triggers enumerate all registered clients and dispatch jobs to each one
- Legacy single-client properties are cleaned up automatically

### 3.4 Legend Tabs in All Workbooks

**What:** Every client workbook (Master Data, Configs, Email Settings, Logs) now gets a **Legend** tab during onboarding.

**How it helps:**
- Clear visual guide explaining column color coding: **white** = editable by client, **blue** = system-managed, **grey** = derived/formula
- Reduces support questions about which columns are safe to edit
- Seeded idempotently — running setup again won't create duplicate Legend tabs

### 3.5 Sidebar UI Hardening with KPIs

**What:** The sidebar now returns structured data with real KPI metrics.

**How it helps:**
- Displays live job progress, prospect counts, referrer stats, and conversion metrics
- Robust error handling — if any data source fails, the sidebar still loads with partial data rather than crashing

### 3.6 Workbook Ownership & Sharing Automation

**What:** Setup now automatically applies ownership standards and shares all 4 client workbooks with the client's admin email.

**How it helps:**
- No manual sharing step needed after onboarding
- Protected ranges enforce column ownership (system columns can't be accidentally edited by the client)
- Sharing failures are logged but never block the onboarding process

### 3.7 Auto-Active Lifecycle Promotion

**What:** After `masterSetupForClient()` completes successfully, the client record is automatically set to `Active` status.

**How it helps:**
- Previously, after onboarding, every menu action would fail with a lifecycle error because the status was stuck at "Ready for Onboarding"
- Eliminates a manual step that was easy to forget and confusing to troubleshoot

### 3.8 Client API Service (`ClientApiService.js`) ⭐ NEW

**What:** Built a brand-new **secure remote operations layer** that allows client workbooks to trigger engine actions without direct script access.

**How it works:**
- Client workbooks send HMAC-authenticated POST requests to the engine's `doPost` endpoint with `type: 'client-api'`
- The engine validates the per-client token, resolves the client context, checks the lifecycle state (`Active` required), and dispatches the requested action
- Supported actions: `generateLinks`, `generateQR`, `sendWelcome`, `refreshDashboard`, `runAll`, `getSidebarData`
- The **`runAll`** action executes Links → QR → Emails in sequence — one-click to process everything
- Every client API call is **audit-logged** with the event type `CLIENT_API_ACTION`
- Failed authentication attempts are logged as `CLIENT_API_ACCESS_DENIED`
- Internal errors are masked — clients see generic messages, never stack traces

**How it helps:**
- Clients can operate their referral engine without ever seeing or touching the backend code
- All actions are authenticated and lifecycle-gated — a paused client's shim won't execute
- Full audit trail of every remote action for compliance

### 3.9 Client Shim — Self-Service Workbook Menu ⭐ NEW

**What:** Built a **lightweight Google Apps Script** that is automatically deployed into each client's Master Data workbook during onboarding.

**What the client sees:**
- A **"Sendly" menu** appears in their spreadsheet with options:
  - *Run All (Links → QR → Emails)* — one-click full pipeline
  - *Generate Referral Links* — create new links for new referrers
  - *Generate QR Codes* — produce QR images for referral URLs
  - *Send Welcome Emails* — send branded welcome emails to referrers
  - *Refresh Dashboard* — update KPI metrics
  - *Dashboard* — open a branded sidebar with live stats
- A **branded sidebar** shows real-time KPIs (Referrers, Active Links, Prospects, Emails Sent) and live job progress with a visual progress bar — auto-refreshes every 5 seconds

**How it's deployed:**
- During onboarding, `deployClientShim_()` uses the **Google Apps Script API** to create a bound script project in the client's Master Data workbook
- The shim code is injected with the correct `ENGINE_URL`, `CLIENT_ID`, and `API_TOKEN` already baked in
- The sidebar HTML is deployed alongside
- URL validation ensures only properly formatted Apps Script deployment URLs are accepted — malformed URLs throw clear error messages

**How it helps:**
- **Zero-touch client experience** — the menu appears automatically after onboarding, no setup required by the client
- Clients never see the engine, the registry, or any backend infrastructure
- All communication is authenticated via HMAC — the client cannot call actions for other clients
- If shim deployment fails, it is logged but never blocks the onboarding process

---

## 4. Bug Fixes & Operational Improvements

### 4.1 Handoff Document Critical Fixes (All Resolved)

Every critical and high-priority issue from the Handoff v3 document has been addressed:

| # | Issue | Resolution |
|:--|:------|:-----------|
| 1 | Duplicate `installApprovedTriggers()` declaration | ✅ Removed — single clean implementation |
| 2 | `backupSystemLog()` using wrong folder ID | ✅ Fixed — now uses `primaryFolderId` |
| 3 | Batch timeout marking jobs as "Complete" instead of "Partial" | ✅ Fixed — timeout now sets status to `Partial` with a descriptive note |
| 4 | Active status never set after onboarding | ✅ Fixed — auto-promotes to Active |
| 5 | Audit log never written to | ✅ Fixed — all 6 call sites wired up |
| 7 | Paused/Disabled/Archived states not enforced | ✅ Fixed — blocked in `validateExecutionContext()` |

### 4.2 Batch Job Timeout Reporting

**Before:** A referral link generation job that timed out at row 150 of 500 would show `Status: Complete`. The operator had no way to know another run was needed.

**After:** The same scenario now shows `Status: Partial — timed out at row 150`. The operator knows immediately to re-run.

### 4.3 Audit Logging — Fully Wired

The audit log is now populated for every significant system event:

| Event | When It's Logged |
|:------|:-----------------|
| `CLIENT_REGISTERED` | New client added to registry |
| `LIFECYCLE_CHANGE` | Status transitions (Draft → Active, Active → Paused, etc.) |
| `MENU_ACTION` | Admin runs any menu action |
| `ACCESS_DENIED` | Unauthorized user attempts a menu action |
| `SETUP_COMPLETE` | Full client onboarding finishes |
| `TRIGGERS_INSTALLED` | Scheduled triggers are created or updated |
| `CLIENT_API_ACTION` | Client runs an engine action via shim |
| `CLIENT_API_ACCESS_DENIED` | Invalid token on a client API request |

### 4.4 Dashboard Deduplication

**Before:** A multi-property submission (3 properties) was counted as 3 submissions on the dashboard.

**After:** Dashboard counts by unique Submission ID — 1 submission, regardless of how many properties.

### 4.5 Confirmation Fan-Out

**Before:** Only the first property row of a multi-property submission received a confirmation email flag.

**After:** All property rows for the same Submission ID are marked as confirmed.

### 4.6 Prospect Schema Expansion

The Prospects sheet has been expanded from **23 columns to 33 columns** to support the richer intake form:

| New Column | Purpose |
|:-----------|:--------|
| Property Type | Residential, Commercial, etc. |
| Property Index | 1st, 2nd, 3rd property in a multi-property submission |
| Is Primary Protest | Flags the main property |
| Mailing Address | Separate from property address |
| Submitter Role | Owner, Agent, Attorney, etc. |
| Terms Agreed At | Consent timestamp |
| Idempotency Key | Duplicate submission prevention |
| Source IP Hash | Fraud detection (hashed, not raw IP) |
| Request Fingerprint | Additional fraud signal |
| Self-Reported Referral | Free-text referral source when no token is used |

---

## 5. Testing & Quality Assurance

### 5.1 Test Coverage Summary

| Category | New Test Files | New Fixtures | Description |
|:---------|:--------------|:-------------|:------------|
| API Security | 2 | 7 | `doPost` envelope validation, signature verification, replay protection |
| Onboarding | 1 | 4 | Full client setup, missing sheet recovery, re-run idempotency, share failures |
| Bulk Operations | 1 | 3 | Referral link generation, welcome email with partial failure, follow-up scheduling |
| Email | 1 | 2 | Template rendering with merge variables, partial timeout handling |
| Audit Log | 1 | 1 | All 6 audit event types verified |
| Batch Timeout | 1 | 3 | Referral, QR, and email timeout → Partial status |
| Multi-Client Triggers | 1 | 2 | Trigger dispatch to all registered clients |
| Legend Tabs | 1 | 1 | Legend sheet seeding and idempotency |
| Sidebar | 1 | 1 | KPI data retrieval and error resilience |
| Token Index | 1 | 2 | Cache hit, cache miss rebuild, negative caching |
| Workbook Sharing | 1 | 1 | Automated sharing and failure logging |
| doGet Config | 1 | 1 | Public config endpoint with per-client auth |
| Client Shim URL | 1 | — | Engine URL resolution, fallback, and malformed URL rejection |
| Live E2E Integration | 3 | — | Full end-to-end against real Google Sheets sandbox |
| **Total** | **~52 files** | **~30 fixtures** | |

### 5.2 Live Sandbox Validation

All critical paths have been validated against a **real Google Sheets environment**, not just mocked harness tests:

- ✅ Full intake path: form submission → doPost → signature verification → prospect row written
- ✅ Idempotency: duplicate submissions return success without double-writing
- ✅ Concurrency: simultaneous submissions serialize via LockService
- ✅ Token lookup: referral token → correct client workbook resolution
- ✅ Multi-client triggers: scheduled jobs dispatch to all active clients
- ✅ Legend tab seeding: all 4 workbooks receive Legend tab on setup
- ✅ Sidebar KPI data: correct metrics returned for active client

### 5.3 Harness Test Infrastructure

Built a comprehensive **Apps Script harness** that simulates the Google Sheets environment locally:
- Mocks for `SpreadsheetApp`, `CacheService`, `LockService`, `ContentService`, `PropertiesService`, `MailApp`, `DriveApp`, `ScriptApp`
- Added `setScriptServiceUrl()` harness support for testing engine URL resolution
- Deterministic `Utilities.getUuid()` for reproducible test runs
- Scenario-driven architecture: each test loads a JSON fixture defining sheets, properties, and expected outcomes
- **93+ harness tests passing**, with defect probes confirming known limitations

---

## 6. Architecture Improvements

### 6.1 Web App Simplification

**What:** Removed 12 adapter/interface files from the web app that duplicated logic already handled by the Google Apps Script backend.

**Why it matters:**
- The public referral form now sends submissions directly to the GAS `doPost` endpoint via signed envelope
- No more Google Sheets API credentials in the web app — reduced attack surface
- Simpler codebase = fewer bugs and easier maintenance

### 6.2 Documentation

Added comprehensive technical documentation:

| Document | Purpose |
|:---------|:--------|
| `0408-referral-engine.md` | Full system architecture and design reference |
| `0408-integration-decisions.md` | Technical decision log with rationale |
| `0408-intake-integration.md` | Intake endpoint specification |
| `gas-live-testing-setup.md` | Reusable guide for GAS sandbox testing |
| `0408-coverage.md` | Test coverage status and gap analysis |
| `0408-phase1-fixes.md` | Handoff document fix verification |

---

## 7. Summary of Business Value

| Before (April 10) | After (April 13) |
|:-------------------|:------------------|
| Single-client trigger support | ✅ Multi-client — all clients get scheduled jobs |
| No API security — open endpoints | ✅ HMAC-signed, nonce-protected, timestamp-validated |
| Audit log empty | ✅ Every significant event logged automatically |
| Batch timeouts silently marked "Complete" | ✅ Clear "Partial" status with row count |
| Manual steps after onboarding | ✅ Automated: sharing, Legend tabs, Active status, client shim |
| Single-property submissions only | ✅ Multi-property intake with deduplication |
| Token lookup scans all workbooks | ✅ O(1) cached Token Index |
| Clients need engine access to run actions | ✅ Self-service menu + branded sidebar in their own workbook |
| ~10 test files | ✅ 52+ test files with live sandbox validation |
| No end-to-end integration tests | ✅ Full E2E against real Google Sheets |

---

## Appendix: Full Commit Log

| Date | Commit | Description |
|:-----|:-------|:------------|
| Apr 13 | `3a68c57` | fix: resolve ClientApiService variable scope and increase fetch timeout |
| Apr 12 | `9691627` | chore: update client registry logic and harness |
| Apr 12 | `7b6fbc0` | feat: implement web app API and client shim for secure client ops |
| Apr 12 | `0d68d67` | fix: Security issue findings |
| Apr 12 | `ae9d2e6` | fix: medium issues in the handoff doc |
| Apr 12 | `7e50128` | test: phase 1 high labeled tests |
| Apr 12 | `1d8e1f4` | feat: handoff guide critical and high prioritized fixes |
| Apr 12 | `be87c3d` | test(live): fix e2e tests and throttle status mapping |
| Apr 12 | `80e0ed3` | test: 4 workbook setup and better test coverage |
| Apr 11 | `c3faf7f` | feat: live integration test |
| Apr 11 | `cf010f0` | feat: integration — web app simplification |
| Apr 11 | `68405b2` | feat: doPost endpoint, multi-property intake, and token index |
| Apr 11 | `5560ec6` | feat: dedupe dashboard counts and fan out confirmations |
| Apr 11 | `db7c778` | feat: phase-a token index and schema scaffolding |
| Apr 11 | `8236ba1` | feat: additional test and integration decisions |
| Apr 10 | `1c34265` | docs: test-coverage plan, design, and GAS live testing guide |
| Apr 10 | `1a09a8b` | chore: update coverage tooling, live runner, and ignore rules |
| Apr 10 | `662b3dd` | docs: update coverage + verification for all 9 scenarios |
| Apr 10 | `24a3849` | test: email template rendering harness test |
| Apr 10 | `f2c37df` | test: bulk operations harness tests |
| Apr 10 | `d192adb` | test: onboarding full-client-setup scenario |
| Apr 10 | `989857c` | feat: register 5 new scenarios in shared test catalog |
| Apr 10 | `b01f122` | feat: add email, referral, and follow-up test fixtures |
| Apr 10 | `4032b21` | feat: add onboarding fixture and scenario definition |
