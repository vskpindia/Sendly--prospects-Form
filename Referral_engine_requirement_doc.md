# Sendly Referral Engine 2.0

Product review, flow overview, and feature requirements converted from `Sendly_Referral_Engine_PRD 1.1.docx`.

## Product Overview

Sendly Referral Engine is a referral management system built on top of Google Sheets with a branded public web surface and internal Apps Script automation. It enables a small business to convert existing customers into active referrers by assigning each one a unique tracked link and QR code, then capturing inbound prospect submissions through a branded web-based intake form.

The system is designed as a single-client deployment for the current engagement. Non-secret business settings live in the admin workbook, Apps Script secrets live in Script Properties, and web-runtime secrets live in Vercel environment variables. No hardcoded operational data should exist in the codebase. The implementation should stay modular and maintainable, but Phase 1 does not include multi-client deployment features. Rollout is internal-first: setup, onboarding, referrer generation, QR assets, and welcome sends must be production-ready before public prospect intake is activated later in Phase 1.

## High-Level System Flow

| Phase | Key Scripts | What Happens |
| --- | --- | --- |
| Setup | `masterSetup()` | Creates the Drive folder structure, one business-data workbook containing only `Referrers` and `Prospects`, and one admin workbook for config, published public config, email settings, logs, errors, dashboards, and helper tabs. Saves IDs to Script Properties and verifies required keys. |
| Onboarding | `Config` sheet, `Email Settings` sheet, `Public Config` sheet, `verifyScriptProperties()` | Admin fills company details, sender identity, email templates, base URL, and runtime settings. A sanitized public-config snapshot is published for the web app. Customer list is imported into `Referrers`. Deployment, trigger, and sender prerequisites are verified before launch. |
| Referral Generation | `generateReferralLinks`, `generateQRCodes`, `sendBatchEmail` | Strong token and URL generated per referrer. QR PNG uploaded to Drive by category. Shareable QR link is saved to `Referrers`. Welcome email sent only to rows that have not already been processed. |
| Prospect Intake | Public referral page, submission API, private append writer | This slice is intentionally deferred until the internal referrer engine is stable. When activated, the public API sanitizes and validates the submission, then hands the canonical append to a private internal writer that owns locking, idempotency reservation, and append-only logging. Accepted rows are queued for later confirmation email delivery. Throttled cases suppress that queue. |
| Ongoing Ops | `backupSystemLog`, `backupOperationalArtifacts`, scheduled refresh jobs, `sendPendingProspectConfirmations()` | System Log is backed up weekly via trigger. Data workbook, admin workbook, and QR assets have documented backup and restore steps. Admin-only refreshes recalculate health and later funnel metrics from source rows. Pending prospect confirmations are sent by an internal batch, not in the public request path. |

## Current Implementation

### Configuration Architecture

- Zero hardcoded business values. Internal workbook and folder IDs stay in Google Script Properties, while web-runtime credentials and internal service secrets stay in Vercel environment variables.
- `Config` and `Email Settings` live in the admin workbook, not the business-data workbook.
- `Public Config` is a sanitized admin-workbook snapshot used by the web app for branding and public copy.
- `Config` stores base URL, batch size, token length, throttle hours, QR image size, deployment environment, sender identity references, and readiness flags.
- `resetScriptProperties()` clears settings for clean re-onboarding.
- `verifyScriptProperties()` checks that all required keys are set.
- `masterSetup()` creates Drive folders, persists IDs, and must be rerunnable without breaking the workbook boundary.

### Referral Link Generation

- Unique token per referrer, generated from a cryptographically strong source with configurable length.
- Collision-safe generation checks existing tokens before assigning a new one, with up to 5 retry attempts.
- Referral URL format: `BASE_URL/ref/TOKEN`.
- Batch cursor system allows safe reruns and resumes from the last processed row (default: 500 rows per batch).
- Idempotent behavior skips rows that already have a token or have already been processed for the current step.

### QR Code Generation

- Generates a QR code PNG for every referrer with a link but no QR yet.
- Primary QR API: `api.qrserver.com`; fallback: `quickchart.io`.
- QR images are uploaded to Google Drive and organized into subfolders by customer category:
  `Standard Customers`, `Realtor Partners`, `Strategic Partners`, `Uncategorized`.
- Shareable Drive link is written back to the `Referrers` sheet.
- Uses the same batch cursor pattern as link generation, so reruns are safe.
- Logs must show which provider was used, which rows were skipped, and whether a run stopped because of quotas or execution time.

### Email System

| Email Type | Triggered By | Notes |
| --- | --- | --- |
| Referral email | `sendBatchEmail()` menu action | Sent to referrers with their unique link and QR code. |
| Prospect confirmation | `sendPendingProspectConfirmations()` internal batch | Accepted submissions are queued with `Confirmation Status = Pending` and later sent by an internal batch unless the submission is throttled, rejected, or manually held. |

- All templates live in `Email Settings`, so non-technical admins can edit them without touching code.
- Merge variables include values such as `{{prospect_first_name}}`, `{{company_name}}`, and `{{referrer_first_name}}`.
- Supports HTML emails, header/footer content, configurable from address, reply-to address, and company branding.
- Welcome sends must be protected by processed flags so reruns do not resend completed emails.
- Prospect confirmations must be retried from internal state, not by replaying the public request.

### Prospect Intake Form

- Branded public web form is served from a custom domain.
- Referrer token is pre-filled automatically through the referral URL.
- Captures fields such as first name, last name, email, phone, property address, and comments.
- Honeypot field filters bots by silently discarding non-empty submissions.
- Formula-injection sanitization is applied to all text inputs to prevent spreadsheet formula attacks.
- Branding such as company name, logo, and intro text is pulled from the sanitized `Public Config` snapshot at render time.
- This intake slice is intentionally activated only after the internal referrer engine has cleared its release gate.

### Submission Throttle and Deduplication

- Configurable throttle window (default: 24 hours) per email address.
- Duplicate checks should cover email, phone, address, and household before a new row is accepted as unique.
- Throttled submissions are still logged in `Prospects` with status `Throttled`, but no confirmation email is sent.
- The public API must call a private internal writer that reserves the idempotency key in a `Submission Ledger` helper tab and uses Apps Script locking before appending a prospect row.
- Replay or concurrent requests with the same idempotency key must return the existing recorded outcome rather than appending another row.

### Observability and Logging

- `System Log` records log ID, timestamp, script name, status, rows processed, rows skipped, errors, and completion time for every run.
- `Errors` records row-level failures including timestamp, script, row number, customer ID, and reason.
- `backupSystemLog()` copies the system log to a dated Drive file, with weekly trigger automation supported.
- `backupOperationalArtifacts()` must cover the business-data workbook, admin workbook, and QR assets with documented restore steps.
- Logs are append-only and must be suitable for operator audit, dispute review, and rerun diagnosis.

## Data Model

| Workbook | Sheet / Tab | Key Columns |
| --- | --- | --- |
| Business-data workbook | `Referrers` | Customer ID, First Name, Last Name, Email, Phone, Category, Property, Token, Referral Link, QR Drive Link, Link Gen Date, Processed Flags, Status, Welcome Email Sent |
| Business-data workbook | `Prospects` | Submission ID, Timestamp, Ref Token, Ref ID, Ref Name, First Name, Last Name, Email, Phone, Property, Comments, Normalized Email, Normalized Phone, Normalized Address, Household Key, Idempotency Key, Dedupe Fingerprint, Submission Status, Confirmation Status, Confirmation Sent At, Source IP Hash, Device Signature, Request Fingerprint, Suspicious Flags, Requires Manual Review |
| Admin workbook | `Config` | Base URL, Batch Size, Token Length, Throttle Hours, QR Image Size, Environment, Company Name, Sender Identity, Reply-To, Website, Logo URL, TLS Ready, Domain Ready, Rollback Reference, Public Config Published At |
| Admin workbook | `Email Settings` | Form Intro, subject/body templates for welcome and confirmation, branding copy, From Name, sender identity values |
| Admin workbook | `Public Config` | Company Name, Logo URL, Form Intro, Public Contact Copy, Base URL, Theme Values, Published At |
| Admin workbook | `System Log` | Log ID, Timestamp, Script Name, Status, Rows Processed, Rows Skipped, Errors, Completion Time, Notes |
| Admin workbook | `Errors` | Timestamp, Script Name, Row Number, Customer ID, Reason |
| Admin workbook | `Dashboard` / `Leaderboard` | Internal referrer-setup health first; later Phase 1 funnel metrics only after intake is active |
| Admin workbook | `Submission Ledger` / helper tabs | Idempotency Key, Submission ID, Result Status, Prospect Row Ref, Locked At, Last Updated At, Trigger State, Backup State |

### Lifecycle and Category Notes

- Referral lifecycle status should support:
  `Invited -> Link Clicked -> Lead Submitted -> Qualified -> Converted / Lost`
- Timestamps for lifecycle changes should be logged.
- Customer categories currently include:
  `Standard Customers`, `Realtor Partners`, `Strategic Partners`, `Uncategorized`

## Gaps and Recommended Requirements

The following capabilities are not in the current codebase and are recommended for a production-grade referral engine.

### Referral Tracking and Attribution

- Track referral count per referrer.
- Add conversion status on prospects such as `Won`, `In Progress`, `Lost`, and `Closed`.
- Support manual attribution when a prospect submits without a token.
- Add a sortable referrer leaderboard by volume and conversion.

### Reward and Incentive Engine (Phase 2)

- Define reward triggers such as "send a $25 gift card when a referral converts."
- Add reward status on `Prospects`: `Pending`, `Issued`, `Redeemed`.
- Notify the referrer when their referral converts.

### Admin Dashboard Tab

- Slice 1 dashboard scope must stay limited to internal referrer-setup health such as imported rows, links generated, QR coverage, welcome sends, failed rows, and last run time.
- Funnel stats, conversion metrics, and leaderboard outputs are later Phase 1 work only after public intake is active.
- Refreshes should run from Apps Script jobs and derive from source records rather than hidden spreadsheet-only logic.

### Referrer Self-Service Portal (Phase 2)

- Add a second authenticated web endpoint where referrers can log in via email, view their unique link and QR, and see how many prospects they have referred.
- Use passwordless authentication through one-time email links.

### QR API Resilience

- Add exponential backoff and retry logic when both QR providers fail.
- Log QR API failure counts to `System Log`.

### CRM / Webhook Integration (Phase 2)

- POST prospect payloads to a configurable webhook URL on form submission.
- Target integrations may include HubSpot, Zapier, or Make.
- Store webhook URL in `Config` and fail gracefully when it is not set.

### Prospect Status Automation

- Trigger follow-up emails based on status changes.
- Allow configurable delay between submission and follow-up.

## Client Onboarding Checklist

| # | Step | Where |
| --- | --- | --- |
| 1 | Client creates a folder in Google Drive and shares it with editor access. | Google Drive |
| 2 | Set `PARENT_FOLDER_ID` in Script Properties. | GAS Editor |
| 3 | Run `masterSetup()` to create folders, the business-data workbook, the admin workbook, and save IDs. | GAS Editor |
| 4 | Run `verifyScriptProperties()` and confirm the required workbook IDs, folder IDs, sender identity, and trigger settings are present. | GAS Editor |
| 5 | Fill in company details, sender identity, and templates in `Config` and `Email Settings`. | Google Sheets |
| 6 | Publish the sanitized `Public Config` snapshot and record custom-domain, TLS, SPF, DKIM, and DMARC readiness. | Google Sheets / GAS Editor / DNS |
| 7 | Import customer data into `Referrers`. | Google Sheets |
| 8 | Run `Generate Referral Links -> Generate QR Codes -> Send Welcome Emails`. | Sendly Engine Menu |
| 9 | Verify the internal referrer-engine release gate, backup paths, and rollback references before exposing intake. | Google Sheets / GAS Editor |
| 10 | Deploy the branded public site and submission API under the business domain. Keep intake inactive until staging smoke passes. | Hosting / Vercel |
| 11 | Install or verify weekly log backup, confirmation, and backup triggers before activating intake. | GAS Editor |
| 12 | Activate intake only after domain, sender, smoke, and operator checks pass. | Hosting / Google Sheets |

## Security and Deployment Notes

- Prefer library-based architecture where possible rather than exposing unnecessary admin surfaces.
- Keep Apps Script secrets in Script Properties and web-runtime secrets in Vercel environment variables; never hardcode them.
- Keep code and customer data separate.
- Keep business logic, config, logs, dashboards, and errors out of the business-data workbook.
- Customer data should not be logged or copied unnecessarily.
- Use multiple layers of security between the core codebase and the business sheets.
- Let the public web app read only the sanitized `Public Config` snapshot, never raw `Config` or `Email Settings` tabs.
- Use a dedicated sender identity or alias and verify SPF, DKIM, and DMARC before launch.
- Use a branded custom domain with valid TLS before activating public intake.
- Keep rollback references, last-known-good deployment details, and operator access checks current.
- Do not add multi-client deployment metadata or registry concepts in Phase 1.

### Fraud-related Controls

- Add duplicate checks based on phone, email, address, and household.
- Capture `Source IP Hash`, `Device Signature`, and `Request Fingerprint` so suspicious repeated patterns can be reviewed without relying on ad hoc notes.
- Add suspicious referral flagging for repeated submissions from the same IP, device, or pattern.
- Reject invalid or unknown referral codes before accepting a submission.

## Nonfunctional Requirements

- Maintain and verify a `Processed` flag before generating referral links or QR codes.
- Keep code and data in separate Google Workspace files.
- The business-data workbook should contain only `Referrers` and `Prospects`.
- Keep configs, dashboards, logs, and helper tabs in a separate admin workbook.
- The log file must be append-only and serve as an audit trail and dispute record.
- Referral codes must be unguessable, such as UUID v4 or cryptographically random values, and never sequential.
- Validate that referral codes exist before logging and reject unknown codes.
- Log every operation, successful or failed, in an append-only log with timestamp, operation type, record ID, status, and useful error message.
- Rerunning a script must never create duplicate emails, PDFs, or SMS sends; every operation should check a processed flag before acting.
- Google six-minute execution limits and email quotas must be accounted for in all long-running flows.
- Throttled submissions must be logged with status `Throttled`, and confirmation email must be suppressed for those rows.
- The system must support documented restore procedures for the business-data workbook, admin workbook, and QR assets.

## Testing and Release Verification

Most Phase 1 verification should be automated so manual testing is limited to release-critical checks.

Milestone completion requires more than one happy-path unit test. Each rollout gate should prove rerun safety, negative-path behavior, and the workbook boundary in addition to primary success cases.

### Automatable Verification

- shared-schema and normalization tests for public submission payloads
- token generation, collision handling, processed-flag, and batch-resume tests
- invalid-token rejection, throttling, dedupe, and idempotent-write tests
- private append-writer, submission-ledger, and append-only logging tests
- QR fallback, retry, shareable-link persistence, and email-template merge tests
- Apps Script workflow tests for status transitions, manual attribution logging, dashboard refresh jobs, and pending-confirmation delivery
- mocked integration tests for the submission path from public API validation through prospect-row and log-row creation
- browser end-to-end tests for valid submission, invalid token handling, duplicate submission handling, throttled submission handling, confirmation suppression, and queued-confirmation delivery
- post-deploy smoke tests for health checks and synthetic submissions

### Manual Testing Checklist

- verify custom domain routing and TLS after first deployment or DNS changes
- verify sender identity setup including SPF, DKIM, and DMARC where applicable
- verify inbox placement, reply-to behavior, and branded email rendering using real mailboxes
- verify the public referral page and form layout on current desktop and mobile browsers
- run one real-user UAT submission from referral link to logged prospect row
- verify suspicious-referral review controls and operator response steps
- verify rollback readiness and operator access before launch

## Referral Form Delivery Options

- Option 1: referrer shares `ref.businessname.com` pointing to the same branded referral page.
- Option 2: production product variant using `tally.so/r/businessname` with a more polished form experience.
- Option 3: host the flow behind a subdomain on a first-party website.
