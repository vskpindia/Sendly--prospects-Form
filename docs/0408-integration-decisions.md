# Integration Decisions: Web Intake ↔ 0408 Referral Engine

> All decisions made during the integration planning sessions (April 11, 2026).
> Items marked **[Rev 2]** were revised after a code-level review of `0408/`
> uncovered constraints in Apps Script and in `registerProspect` / dashboard
> counting logic.

---

## Architecture

1. **`0408/` is the main backend** — It's the source of truth for referrer management, prospect intake, token generation, email, QR codes, and dashboard. The web app integrates with it, not the other way around.

2. **Apps Script Web App (`doPost`) instead of Service Account** — The web form will call the `0408/` script via a deployed Apps Script web app URL, instead of using Google Sheets REST API with a service account. This eliminates per-client sheet sharing.

   **[Rev 2] 2a. HMAC authentication lives in the request body, not headers.**
   Apps Script `doPost(e)` does **not** expose HTTP request headers to the script — only `e.postData.contents`. All authentication data must be inside the JSON body envelope:

   ```json
   {
     "timestamp": "2026-04-11T14:22:00.000Z",
     "nonce": "<uuid>",
     "keyId": "web-v1",
     "signature": "<hex hmac-sha256>",
     "payload": { ... }
   }
   ```

   The signature covers `timestamp + "." + nonce + "." + JSON.stringify(payload)` using `SENDLY_SIGNING_SECRET`. `doPost` verifies:
   - Timestamp skew within ±5 minutes.
   - Nonce not seen in `CacheService` (10-minute replay window).
   - Signature matches via a hand-rolled constant-time comparison (Apps Script has no `timingSafeEqual`).

   The web app's existing `signPrivateAppendRequest` (`apps/web/src/internal/private-append-client.ts`) is extended to produce this envelope shape.

   **[Rev 2] 2b. `doPost` wraps its entire write path in `LockService.getScriptLock().waitLock(10000)`.** This serializes writes per script and fixes a pre-existing race in the throttle-check → append sequence inside `registerProspect`. On lock-acquire timeout, `doPost` returns 503.

3. **Multi-client system** — The system will serve multiple clients, each with their own set of workbooks.

4. **Token Index for client routing** — A new `Token Index` sheet in the Master Registry will map `token → clientId → masterDataId`, so the system can resolve which client a referral token belongs to.

   **[Rev 2] 4a. The Token Index is a cache, not a source of truth.** It is self-healing:
   - `generateReferralLinksForClient` writes Token Index rows inline (happy path).
   - `doPost` looks up the token in the index first.
   - **On miss**, if the token matches the expected format regex and is not in a short-lived negative cache, `doPost` triggers a full-scan rebuild for that client before failing. This prevents drift from manual token edits in the sheet and prevents attackers from forcing expensive rebuilds with garbage tokens.
   - A daily time-trigger rebuilds the index from scratch as a safety net.

---

## Data Model

5. **Keep the 0408 Prospects 23-column schema** — The existing columns stay as-is. The 0408 engine's reads and writes won't be modified.

6. **Add extra columns (24+) for web-form-specific fields** — Appended after column W. These are readable by future 0408 code via named header lookup but ignored by existing positional readers.

   **[Rev 2] Column 24+ layout:**

   | Col | Name | Purpose |
   |---|---|---|
   | 24 | `Property Type` | `Primary` or `Additional` (readability only; not used for counting) |
   | 25 | `Property Index` | 1 = primary, 2, 3, … (stable ordering within a submission) |
   | 26 | `Is Primary Protest` | Web form field |
   | 27 | `Mailing Address` | Web form field |
   | 28 | `Submitter Role` | Web form field |
   | 29 | `Terms Agreed At` | Terms acceptance timestamp |
   | 30 | `Idempotency Key` | Web replay detection |
   | 31 | `Source IP Hash` | Fraud signal |
   | 32 | `Request Fingerprint` | Fraud signal |
   | 33 | `Self-Reported Referral` | Optional referral attribution |

7. **Split the web form's single `name` field** into `Prospect First Name` + `Prospect Last Name` to match the 0408 schema.

8. **Match the 0408 submission ID format** — Use `SUB-XXXXXXXX` instead of the web app's current `sub-xxx-xxx`.

9. **[Rev 2] One row per property, written atomically via a new function.**
   Client requirement: each property gets its own row in the Prospects sheet, all rows sharing a single `Submission ID`.

   This is implemented via a **new** function `registerProspectWithProperties(clientContext, payload, properties[])` in `0408/ProspectService.js`. The existing `registerProspect` is left untouched so the sidebar's own intake path and all existing tests remain stable.

   **Invariants of `registerProspectWithProperties`:**
   - `sanitizeSubmission`, `validateProspectSubmission`, token existence check, throttle check, referrer lookup, and duplicate check each run **exactly once per submission**, not per row.
   - Duplicate check evaluates the primary property only.
   - A single `SUB-XXXXXXXX` ID is generated and shared across all rows.
   - All rows are written in a single `sheet.getRange(...).setValues(rows)` call — the closest Apps Script gets to an atomic multi-row append. Combined with the `LockService` wrapper in `doPost`, concurrent submissions cannot interleave.
   - `Property Index = 1` is the canonical primary row. All per-submission lookups (`getProspectBySubmissionId`, confirmation email, etc.) naturally land on it via `findRowByKey`'s first-match behavior.
   - On `Hard Duplicate` from the duplicate check, the function **rejects without writing** and returns `{ ok: false, code: "duplicate" }`. This is a behavior change from `registerProspect` (which writes Throttled rows) and is specific to the new function.

---

## Dedup Policy

**[Rev 2] 9a. One submission per prospect, ever.** A prospect may submit only once; subsequent attempts by the same email or phone are rejected as `Hard Duplicate` by `checkDuplicateProspectForClient` (existing logic in `SecurityService.js:45-47` is kept as-is).

**9b. Idempotency and dedup are separate layers and must not be collapsed.**
- **Idempotency key** (10-min `CacheService` window inside `doPost`, keyed on `payload.idempotencyKey`) catches network retries of the *same* submission. A hit returns the existing `submissionId` silently with `replayed: true`.
- **Hard Duplicate check** catches a *different* submission from the same prospect and returns a user-visible error.
- Idempotency check runs **inside** the `LockService` block so two concurrent retries cannot both miss the cache.

**9c. Re-submission UX.** On `Hard Duplicate`, the web app shows a generic message: **"We've already received your submission."** No support email, no "contact us" link — the policy is one-and-done.

**9d. Throttle window stays as defense in depth.** `checkThrottleWindowForClient` is redundant under one-and-done dedup but is kept for cheap extra protection against burst traffic before the dedup check runs.

---

## Required 0408 Changes for Multi-Row Safety

These changes **must ship in the same deploy** as `registerProspectWithProperties`. Without them, a single 3-property submission would inflate referral counts and leave orphaned `Confirmation Email Sent = false` flags.

### 9e. Distinct-by-Submission-ID counting in the dashboard

`refreshDashboardForClient` in `0408/LogService.js` currently counts rows with matching `Ref Customer ID` as `referralCount` (lines 98-103). Under multi-row submissions this inflates counts by the number of properties per submission.

**Fix:** Replace the counter loop with a `Set`-based distinct count on `Submission ID`. Same pattern applies to the `submissionsThisMonth` KPI (lines 117-120).

This change is **backward compatible** with legacy single-row data (every existing row has a unique Submission ID, so distinct-by-ID yields the same result as the old counter). It is also strictly more correct than the existing code for the engine in isolation.

### 9f. `markConfirmationEmailSent` fan-out

`findRowByKey` in `0408/SheetService.js` returns only the first match, so `markConfirmationEmailSent` (`ProspectService.js:17-22`) would mark only the primary row of a multi-property submission, leaving satellite rows at `Confirmation Email Sent = false` forever.

**Fix:** Add a new helper `findAllRowsByKey` in `SheetService.js` and update `markConfirmationEmailSent` to loop over all matching rows. Idempotent; backward compatible with single-row data.

### 9g. Confirmation email stays 1:1 with submissions

`sendProspectConfirmationForClient` (`EmailService.js:59-78`) already reads only the primary row via `getProspectBySubmissionId` and sends one email citing the primary property address. **No change needed.** This is documented here so future refactors don't accidentally switch to row-iteration.

### 9h. Future processors must be distinct-by-Submission-ID from day 1

The scaffolding columns `Follow-Up 1 Sent`, `Follow-Up 2 Sent`, `Webhook Posted`, `Reward Status`, `Reward Issued`, `Reward Notification Sent` have no live processor code today. Whoever builds those processors must iterate **distinct Submission IDs**, not raw rows. Documented in `0408-referral-engine.md` as a design constraint.

---

## Web App Role

10. **Web app becomes a thin security/validation layer** — It keeps: form UI, Turnstile fraud challenge, honeypot bot check, rate limiting, request guards, HMAC envelope signing. It removes: direct Sheets API calls, service account credentials, `GoogleSheetsProspectWriter`, `GoogleSheetsTokenValidator`.

11. **All business logic lives in `0408/`** — Token validation, client resolution, prospect writing, throttle checks, duplicate detection, confirmation emails — all handled by the existing Apps Script functions.

12. **Public config moves to Apps Script** — Company name and form intro text will be served by the `0408/` script (via `doGet()` or combined with the token validation call), replacing the `GoogleSheetsPublicConfigProvider` that used a service account.

    **[Rev 2] 12a. Public config is cached at the Vercel edge** via Next.js `export const revalidate = 300;` (5-minute ISR) on the route segment that fetches it. Worst case: admins see stale company name for up to 5 minutes after editing. Avoids burning Apps Script URL-fetch quota and ~500ms of first-paint latency per visitor.

### [Rev 2] 12b. Error / timeout contract between web ↔ `doPost`

- Vercel → Apps Script fetch timeout: **8 seconds** (covers Apps Script cold start tail).
- Retries: **1 automatic retry** on network error or 5xx, reusing the same idempotency key.
- On final failure: `/api/referrals/submit` returns **503** with a user-facing "We couldn't record your submission — please try again in a moment." **Fail closed**; no Vercel-side queue.
- Apps Script responses use a strict envelope:
  ```json
  { "ok": true,  "submissionId": "SUB-XXXXXXXX", "replayed": false }
  { "ok": false, "code": "duplicate" | "invalid_token" | "unauthorized" | "throttled" | "internal", "error": "..." }
  ```
  The web app only trusts `ok: true` + `submissionId`.

---

## Shared Package (`@sendly/shared`)

13. **Keep `submissionSchema`** — The web app still uses it to validate form payloads before forwarding to Apps Script.

14. **Retire `privateWriterContract` and `prospectSheetContract`** — No longer used since the web app no longer writes to Sheets directly. **Delete** from the codebase rather than leaving dormant; `git log` retains history if we ever need to resurrect them.

---

## Client Access

15. **Auto-share client workbooks during onboarding** — `Setup.js` will share the created workbooks with the client's admin email after `masterSetupForClient` completes.

    **[Rev 2] 15a. Per-workbook roles, explicit:**

    | Workbook | Role |
    |---|---|
    | Master Data | Viewer |
    | Configs | Editor |
    | Email Settings | Editor |
    | Logs | **Not shared** |

    **[Rev 2] 15b. Share failures are logged, not thrown.** Each `DriveApp.getFileById().addViewer()` / `.addEditor()` call is wrapped in try/catch. Failures call `logError` and continue — onboarding must not fail atomically on a share error. Non-Google admin emails result in `addViewer` sending a Google invite; this is acceptable behavior and documented.

---

## Documentation

16. **System docs saved to `docs/0408-referral-engine.md`** — Full architecture, file reference, data model, user flows, business logic, testing architecture. Will be updated to document the distinct-by-Submission-ID counting invariant (see 9e/9h).

17. **Integration analysis saved to `docs/0408-intake-integration.md`** — Current state analysis, schema mismatches, field mapping, integration strategy. **Note:** this doc describes the superseded service-account direct-write approach and is kept for historical context only.

18. **This decisions doc saved to `docs/0408-integration-decisions.md`** — All decisions from the planning sessions, including Rev 2 revisions.

---

## Rollout Dependency Graph

The following changes are **coupled** and must land in the same deploy or else the system is in an inconsistent state:

- `registerProspectWithProperties` (new) **↔** distinct-by-Submission-ID counting in `refreshDashboardForClient` (9e)
- `registerProspectWithProperties` (new) **↔** `findAllRowsByKey` + `markConfirmationEmailSent` fan-out (9f)
- `doPost` endpoint **↔** `LockService` wrapper + HMAC envelope verification (2a, 2b)
- `doPost` endpoint **↔** idempotency key cache check (9b)
- Web app envelope signer **↔** `doPost` envelope verifier (must agree on signature input format)

New columns 24+ in the Prospects sheet (Decision 6) can ship ahead of the write path — they are additive and ignored by existing code.
