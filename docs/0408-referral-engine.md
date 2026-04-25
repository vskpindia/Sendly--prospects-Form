# Sendly Referral Engine — `0408/` Technical Documentation

> [!NOTE]
> This document covers the Google Apps Script backend project in `0408/`. Integration with the web-based referral intake system (`apps/web/`) is covered separately.

---

## 1. System Overview

### What is `0408/`?

The `0408/` directory at the project root is a **Google Apps Script (GAS) project** that implements the **Sendly Referral Engine** — a multi-tenant referral management platform built entirely on top of Google Sheets, Google Drive, and Gmail. The folder name corresponds to the stabilization date (April 8, 2026).

It is deployed to Google Apps Script via [clasp](https://github.com/nicholaswmin/clasp) and runs server-side inside Google's infrastructure. The script is bound to a Google Sheets spreadsheet and exposes a custom menu ("Sendly Engine") for admin operations.

### Technology Stack

| Layer | Technology |
|---|---|
| Runtime | Google Apps Script (V8 engine) |
| Data Storage | Google Sheets (multi-workbook) |
| File Storage | Google Drive (QR images, log backups) |
| Email | Gmail / GmailApp API |
| Deployment | clasp CLI → Apps Script |
| Testing | Vitest + custom in-memory harness (`tests/0408/`) |
| Timezone | `America/Chicago` |
| Logging | Stackdriver (exception logging) |

### Architecture Diagram

```mermaid
graph TB
    subgraph "Google Sheets UI"
        MENU["Sendly Engine Menu"]
        SIDEBAR["Live Dashboard Sidebar"]
    end

    subgraph "Entry Layer"
        MAIN["Main.js<br/>Menu dispatch, sidebar"]
        SETUP["Setup.js<br/>Client onboarding"]
    end

    subgraph "Client Context Layer"
        CCS["ClientContextService.js<br/>Context resolution"]
        RS["RegistryService.js<br/>Master registry CRUD"]
    end

    subgraph "Core Business Layer"
        REFS["ReferralService.js<br/>Token generation, link building"]
        REFR["ReferrerService.js<br/>Referrer lookup"]
        PROS["ProspectService.js<br/>Prospect registration"]
    end

    subgraph "Communication Layer"
        EMAIL["EmailService.js<br/>Welcome + confirmation emails"]
        QR["QRService.js<br/>QR code generation"]
        SMS["SmsPlaceholderService.js<br/>SMS stub (Phase 2)"]
    end

    subgraph "Infrastructure Layer"
        SHEET["SheetService.js<br/>Workbook/sheet access"]
        CONFIG["ConfigService.js<br/>Config + template rendering"]
        PROP["PropertyService.js<br/>Script properties"]
        CONST["Constants.js<br/>Enums + column maps"]
        TRIGGER["TriggerService.js<br/>Scheduled triggers"]
        UTILS["Utils.js<br/>Utility functions"]
    end

    subgraph "Security Layer"
        SEC["SecurityService.js<br/>Admin auth, sanitization, throttle, dedup"]
        VAL["ValidationService.js<br/>Field validation"]
    end

    subgraph "Observability Layer"
        LOG["LogService.js<br/>System log, errors, dashboard refresh"]
        JOB["JobService.js<br/>Job tracking"]
    end

    subgraph "Google Workspace"
        REGISTRY[("Master Registry<br/>Spreadsheet")]
        MD[("Master Data<br/>Workbook")]
        CFG[("Configs<br/>Workbook")]
        ES[("Email Settings<br/>Workbook")]
        LOGS[("Logs<br/>Workbook")]
        DRIVE[("Google Drive<br/>QR folders")]
        GMAIL[("Gmail<br/>Outbound email")]
    end

    MENU --> MAIN
    SIDEBAR --> MAIN
    MAIN --> CCS
    MAIN --> SETUP
    SETUP --> RS
    CCS --> RS
    RS --> REGISTRY
    REFS --> SHEET
    REFS --> CONFIG
    REFS --> JOB
    REFR --> SHEET
    PROS --> SHEET
    PROS --> SEC
    PROS --> VAL
    EMAIL --> CONFIG
    EMAIL --> GMAIL
    QR --> DRIVE
    SHEET --> MD
    SHEET --> CFG
    SHEET --> ES
    SHEET --> LOGS
    LOG --> SHEET
    JOB --> SHEET
    SEC --> RS
    TRIGGER --> LOG
    TRIGGER --> EMAIL
```

---

## 2. File-by-File Reference

### Entry Points

#### [Main.js](file:///f:/Sendly/0408/Main.js)
The primary entry point. Creates the "Sendly Engine" custom menu in Google Sheets with actions: Onboard New Client, Generate Referral Links, Generate QR Codes, Send Welcome Emails, Refresh Dashboard, Show Live Dashboard, and Verify Setup.

**Key functions:**
- `onOpen()` — Builds the custom menu
- `dispatchMenuAction(action)` — Central dispatch with admin email validation before executing any action
- `showOnboardDialog()` — Prompts for client ID and name, then calls `onboardClient()`
- `showSidebar()` — Opens the live dashboard sidebar
- `getSidebarData()` — Returns current job status and KPIs for the sidebar to poll

#### [Code.js](file:///f:/Sendly/0408/Code.js)
Empty placeholder required by Apps Script. Contains only a stub `myFunction()`.

---

### Client Context Layer

#### [ClientContextService.js](file:///f:/Sendly/0408/ClientContextService.js)
Resolves and normalizes client context objects from registry records. The `clientContext` object is the primary parameter passed through the entire system — it contains all IDs needed to locate a client's workbooks.

**Key functions:**
- `getClientContext(clientId)` — Loads a client record from the registry and normalizes it
- `normalizeClientContext_(record)` — Maps various field naming conventions to a canonical shape
- `requireClientContext(ctx)` — Validates `clientId` and `clientName` exist
- `requireClientWorkspace(ctx)` — Validates the workspace folder ID exists
- `requireWorkbookIds(ctx)` — Validates all 4 workbook IDs exist
- `getActiveClientContexts()` — Returns contexts for all clients with status "Active"

**The canonical `clientContext` shape:**
```javascript
{
  clientId, clientName, lifecycleStatus,
  primaryFolderId, masterDataId, configsId, emailSettingsId, logsId,
  adminEmail, backupAdminEmails, approvedLibraryVersion,
  environment, featureFlags, intakeDomain,
  raw  // original record
}
```

#### [RegistryService.js](file:///f:/Sendly/0408/RegistryService.js)
CRUD operations against the **Master Registry** spreadsheet — the central directory of all onboarded clients.

**Key functions:**
- `getMasterRegistrySpreadsheet()` — Opens the registry via `MASTER_REGISTRY_ID` script property
- `getClientRegistryRecord(clientId)` — Finds a single client by ID
- `getAllClientRegistryRecords()` — Returns all clients as structured objects
- `registerClient(record)` — Appends a new client row (17 columns)
- `updateClientRegistryRecord(clientId, updates)` — Updates individual fields on an existing row
- `validateClientLifecycleState(clientId, allowedStates)` — Ensures the client is in an allowed lifecycle state
- `validateAdminEmail(clientId, email)` — Checks the email against the primary + backup admin allowlist
- `validateApprovedVersion(clientId, version)` — Ensures the script version matches the approved version
- `logRegistryAudit(eventType, adminEmail, clientId, oldValue, newValue, notes)` — Appends an audit log row

---

### Core Business Layer

#### [ReferralService.js](file:///f:/Sendly/0408/ReferralService.js)
Token generation, referral URL construction, and batch link generation with job tracking.

**Key functions:**
- `generateFriendlyReferralToken(clientContext)` — Creates a URL-safe token from UUID entropy (see [Business Logic §5.1](#51-token-generation))
- `generateInternalSecureId()` — Returns a raw UUID v4 for internal correlation
- `buildReferralUrl(clientContext, token)` — Concatenates `BASE_URL/?ref=TOKEN`
- `tokenExistsForClient(clientContext, token)` — Collision check against existing referrers
- `generateReferralLinksForClient(clientContext)` — Batch processor that iterates `Referrers` rows, generates tokens + URLs for rows missing links, skips already-processed rows, and tracks job progress

#### [ReferrerService.js](file:///f:/Sendly/0408/ReferrerService.js)
Read-only lookups against the `Referrers` sheet.

**Key functions:**
- `getReferrerById(clientContext, customerId)` — Returns a full referrer object by Customer ID
- `getReferrerByToken(clientContext, token)` — Checks if a token exists (boolean return)

#### [ProspectService.js](file:///f:/Sendly/0408/ProspectService.js)
Prospect registration and status management. This is the core function called when a prospect submits a referral form.

**Key functions:**
- `registerProspect(clientContext, payload)` — The main prospect intake pipeline (see [User Flow §4.5](#45-prospect-submission-flow))
- `getProspectBySubmissionId(clientContext, submissionId)` — Returns a full prospect object
- `markWelcomeEmailSent(clientContext, customerId)` — Flips the `Welcome Email Sent` flag on a referrer row
- `markConfirmationEmailSent(clientContext, submissionId)` — Flips the `Confirmation Email Sent` flag on a prospect row

---

### Communication Layer

#### [EmailService.js](file:///f:/Sendly/0408/EmailService.js)
Email construction and dispatch using Gmail, with quota management.

**Key functions:**
- `checkGmailQuota_(clientContext)` — Checks remaining daily quota, logs warnings at <50 and errors at 0
- `dispatchEmail(to, subject, htmlBody)` — Low-level Gmail send
- `buildEmailPayload(clientContext, templateCode, mergeData)` — Renders a template with merge variables
- `sendWelcomeEmailForClient(clientContext, customerId)` — Sends a personalized welcome email with referral link + QR code to a single referrer
- `sendProspectConfirmationForClient(clientContext, submissionId)` — Sends a confirmation email to a prospect after submission

#### [QRService.js](file:///f:/Sendly/0408/QRService.js)
QR code image generation with dual-provider resilience.

**Key functions:**
- `generateQRCodesForClient(clientContext)` — Batch processor for all referrers needing QR codes, with job tracking
- `generateQRCodeForReferrer(clientContext, customerId, referralUrl, category)` — Generates a single QR image via primary API (`api.qrserver.com`), falls back to `quickchart.io`, uploads PNG to Drive
- `getCategoryQRFolder(clientContext, category)` — Finds or creates a `QR - {category}` subfolder in the client's Drive workspace

#### [SmsPlaceholderService.js](file:///f:/Sendly/0408/SmsPlaceholderService.js)
Phase 2 stub. Returns `{ enabled: false, mode: 'placeholder' }`. No-op for all functions.

---

### Configuration Layer

#### [ConfigService.js](file:///f:/Sendly/0408/ConfigService.js)
Sheet-based configuration and email template rendering.

**Key functions:**
- `getConfigValue(clientContext, key)` — Reads a single config value from the `Config` sheet (column-based, row 1 = headers, row 2 = values)
- `setConfigValue(clientContext, key, value)` — Writes a config value
- `renderTemplate(clientContext, templateCode, mergeData)` — Looks up a template by code in the `Templates` sheet, validates it's enabled, applies `{{variable}}` merge substitutions, and auto-injects `company_name` from Brand Settings
- `getBrandSettings(clientContext)` — Returns all Brand Settings as a key-value object

#### [Constants.js](file:///f:/Sendly/0408/Constants.js)
All system-wide enumerations and column maps returned as functions (GAS pattern).

**Key exports:**
- `getWorkbookRoles()` — `MASTER_DATA`, `CONFIGS`, `EMAIL_SETTINGS`, `LOGS`
- `getSheetNames()` — All 14 sheet names used in the system
- `getRegistryLifecycleStatuses()` — `Draft → Setup In Progress → Ready for Onboarding → Active → Paused → Disabled → Archived`
- `getReferralLifecycleStatuses()` — `Invited → Link Clicked → Lead Submitted → Qualified → Converted → Lost`
- `getProspectStatuses()` — `Submitted, Throttled, Confirmed, Qualified, Won, Lost, Closed`
- `getRewardStatuses()` — `None, Pending, Issued, Redeemed`
- `getDuplicateResults()` — `Clean, Hard Duplicate, Soft Flag`
- `getScriptPropertyKeys()` — All 11 script property key constants
- `getConfigKeys()` — All 13 config sheet column names
- `getColumnMaps()` — Column index map for the `CLIENT_REGISTRY` sheet (17 columns)

#### [PropertyService.js](file:///f:/Sendly/0408/PropertyService.js)
Thin wrapper around `PropertiesService.getScriptProperties()`.

**Key functions:**
- `getScriptProperty(key)`, `setScriptProperty(key, value)`, `setScriptPropertiesMap(map)`
- `getRequiredProperty(key)` — Throws if value is missing
- `clearClientRuntimeProperties()` — Deletes all properties except protected infra keys
- `setRuntimeIds(runtimeIds)` — Bulk-sets workbook/folder IDs

#### [Utils.js](file:///f:/Sendly/0408/Utils.js)
General-purpose utilities: `generateUuid()`, `formatTimestamp()`, `safeTrim()`, `toBoolean()`, `chunkArray()`, `isBlank()`.

---

### Infrastructure Layer

#### [SheetService.js](file:///f:/Sendly/0408/SheetService.js)
The data access layer. Resolves workbook IDs from client context and provides sheet accessors and query primitives.

**Key functions:**
- `getWorkbookByRole(clientContext, workbookRole)` — Opens a spreadsheet by role (`MASTER_DATA`, `CONFIGS`, `EMAIL_SETTINGS`, `LOGS`)
- `getReferrersSheet(ctx)`, `getProspectsSheet(ctx)`, `getConfigSheet(ctx)`, `getTemplatesSheet(ctx)`, `getSystemLogSheet(ctx)`, `getErrorsSheet(ctx)`, `getTriggerAuditSheet(ctx)`, `getJobStatusSheet(ctx)`, `getBrandSettingsSheet(ctx)`, `getMergeVariablesSheet(ctx)`, `getLookupListsSheet(ctx)` — One accessor per sheet
- `getHeaderMap(sheet)` — Returns `{ headerName: columnIndex }` map from row 1
- `findRowByKey(sheet, headerName, value)` — Linear scan to find a row by column value; returns row number or `-1`
- `mapRowToObjectByColumnOrder(headers, row)` — Converts a flat value array to a named object using header positions

#### [Setup.js](file:///f:/Sendly/0408/Setup.js)
Client workspace provisioning and onboarding.

**Key functions:**
- `onboardClient(clientId, clientName)` — Entry point: provisions workspace, then runs master setup
- `provisionClientWorkspaceForClient(clientId, clientName)` — Creates Drive folder under the onboarding root, updates registry to "Setup In Progress"
- `masterSetupForClient(clientContext)` — Creates the 4 workbooks with required sheets, seeds headers + defaults, updates registry to "Ready for Onboarding", verifies setup, sets active client
- `seedHeaders_(masterData, configs, emailSettings, logs)` — Seeds header rows for all 14 sheets
- `seedDefaults_(configs, emailSettings)` — Seeds default config values, lookup lists, dashboard structure, 4 email templates, merge variable definitions, and blank brand settings
- `verifySetupForClient_(clientId)` — Validates all 5 runtime IDs are present

#### [TriggerService.js](file:///f:/Sendly/0408/TriggerService.js)
Manages scheduled Apps Script triggers.

**Installed triggers (4):**
1. `resumeWelcomeEmailsTrigger` — Daily at 8am — Resumes incomplete welcome email batches
2. `runScheduledFollowUpsTrigger` — Daily at 9am — Runs follow-up emails (Phase 2 stub)
3. `backupSystemLogTrigger` — Weekly — Backs up system log to Drive as JSON
4. `rebuildTokenIndexTrigger` — Daily at 3am — Full rebuild of the Token Index sheet from all active clients' referrer data (safety net for the self-healing cache in `resolveClientContextByReferralToken`)

**Key functions:**
- `installApprovedTriggers(clientContext)` — Deletes all existing managed triggers, installs the 4 above
- `deleteManagedTriggers()` — Removes all triggers whose handler name contains "Trigger"

---

### Security Layer

#### [SecurityService.js](file:///f:/Sendly/0408/SecurityService.js)
Multi-layer security validation, input sanitization, and duplicate/throttle detection.

**Key functions:**
- `validateExecutionContext(options)` — Runs all 4 security checks: folder match, lifecycle state, admin email, library version
- `validateFolderMatch(clientId, folderId)` — Ensures the script's folder matches the registry record
- `validateFeatureFlag(clientId, flag)` — Checks if a feature flag is enabled
- `sanitizeInput(value)` — Strips formula-injection prefixes (`=`, `+`, `-`, `@`) by prepending `'`
- `sanitizeSubmission(payload)` — Applies `sanitizeInput` to all string values in a payload
- `checkDuplicateProspectForClient(clientContext, payload)` — Three-tier dedup (see [Business Logic §5.4](#54-duplicate-detection))
- `checkThrottleWindowForClient(clientContext, email)` — Time-based throttle on repeat submissions (see [Business Logic §5.3](#53-throttle-window))
- `rejectInvalidTokenAttempt(clientContext, token)` — Logs a security event and throws

#### [ValidationService.js](file:///f:/Sendly/0408/ValidationService.js)
Field-level validation for referrer records and prospect submissions.

**Key functions:**
- `validateRequiredFields(payload, fields)` — Checks for missing/empty fields
- `validateEmailAddress(email)` — Regex validation
- `validatePhoneNumber(phone)` — Digits-only, minimum 10 digits
- `validateReferrerRecord(record)` — Validates 6 required fields + email + phone
- `validateProspectSubmission(payload)` — Validates 5 required fields + email + phone

---

### Observability Layer

#### [LogService.js](file:///f:/Sendly/0408/LogService.js)
System logging, error logging, dashboard refresh, and welcome email batch processing.

**Key functions:**
- `logSystemEvent(clientContext, event)` — Appends to `System Log` (9 columns): log ID, timestamp, script name, status, rows processed/skipped, errors, completion time, notes
- `logError(clientContext, error)` — Appends to `Errors` (6 columns): timestamp, script name, row number, customer ID, reason, payload
- `logSecurityEvent(clientContext, event)` — Routes security events to the error log
- `backupSystemLog(clientContext)` — Exports system log as a dated JSON file to Drive
- `refreshDashboardForClient(clientContext)` — Recalculates referral counts, conversion counts, conversion rates per referrer, plus KPI metrics (total referrers, active links, submissions this month)
- `sendWelcomeEmailsForClient(clientContext)` — Batch email sender with job tracking, quota guard, and timeout guard
- `calculateSummaryMetrics(clientContext)` — Returns summary KPIs
- `runScheduledFollowUps(clientContext)` — Phase 2 stub (no-op)

#### [JobService.js](file:///f:/Sendly/0408/JobService.js)
Job lifecycle management for long-running batch operations.

**Key functions:**
- `startJob(clientContext, jobType, totalRows)` — Creates a new job row with status "Running", returns a `JOB-XXXXXXXX` ID
- `updateJobProgress(clientContext, jobId, processed, skipped, errors, notes)` — Updates progress counters
- `completeJob(clientContext, jobId, ...)` — Sets status to "Complete"
- `failJob(clientContext, jobId, ...)` — Sets status to "Error"
- `getCurrentJobStatus(clientContext)` — Returns the most recent job row as a structured object

---

### UI Layer

#### [Sidebar.html](file:///f:/Sendly/0408/Sidebar.html)
A real-time dashboard sidebar rendered inside Google Sheets, polling `getSidebarData()` every 5 seconds.

**Features:**
- **Current Job** card — Shows job type, status badge (Running/Complete/Error), progress bar with percentage, processed/skipped/error counters, timestamps, and notes
- **Quick Stats** card — Shows 4 KPIs: Total Referrers, Active Links, Total Prospects, Emails Sent
- Auto-refresh with timestamp display
- Styled with Google Sans font, green/purple accent palette, rounded cards, and pill-style status badges

---

### Testing

#### [TestSupport.js](file:///f:/Sendly/0408/TestSupport.js)
An 877-line test infrastructure file that provides sandbox reset, fixture seeding, scenario execution, and workbook state diffing. See [§6. Testing Architecture](#6-testing-architecture) for full details.

---

## 3. Data Model

### Workbook Architecture

```mermaid
graph LR
    subgraph "Shared (1 per deployment)"
        REG["Master Registry Spreadsheet"]
    end

    subgraph "Per-Client (4 workbooks + 1 Drive folder)"
        MD["Master Data"]
        CF["Configs"]
        ES["Email Settings"]
        LG["Logs"]
        DR["Drive Folder"]
    end

    REG -->|"stores IDs for"| MD
    REG -->|"stores IDs for"| CF
    REG -->|"stores IDs for"| ES
    REG -->|"stores IDs for"| LG
    DR -->|"contains QR subfolders"| MD
```

### Master Registry Spreadsheet

Shared across all clients. Accessed via `MASTER_REGISTRY_ID` script property.

#### Client Registry Sheet (17 columns)

| # | Column | Description |
|---|---|---|
| 1 | Client ID | Unique identifier (e.g., `client-0408`) |
| 2 | Client Name | Display name (e.g., `Sample Realty`) |
| 3 | Primary Admin Email | Main admin email for authorization |
| 4 | Backup Admin Emails | Semicolon-separated list of backup admins |
| 5 | Primary Folder ID | Google Drive workspace folder ID |
| 6 | Environment | `DEV`, `sandbox`, or `production` |
| 7 | Lifecycle Status | One of: `Draft`, `Setup In Progress`, `Ready for Onboarding`, `Active`, `Paused`, `Disabled`, `Archived` |
| 8 | Feature Flags | Semicolon-separated (e.g., `rewards;webhook;portal;sms;followup`) |
| 9 | Approved Library Version | Version lock (e.g., `1.0.0`) |
| 10 | Intake Domain | Public domain for the referral form |
| 11 | Master Data ID | Spreadsheet ID for the Master Data workbook |
| 12 | Configs ID | Spreadsheet ID for the Configs workbook |
| 13 | Email Settings ID | Spreadsheet ID for the Email Settings workbook |
| 14 | Logs ID | Spreadsheet ID for the Logs workbook |
| 15 | Setup Date | When setup completed |
| 16 | Last Activity | Last operation timestamp |
| 17 | Notes | Free-text notes |

#### Audit Log Sheet (3+ columns)

| Column | Description |
|---|---|
| Timestamp | When the event occurred |
| Client ID | Which client was affected |
| Event | Description of the registry change |

---

### Master Data Workbook (per client)

#### Referrers Sheet (18 columns)

| # | Column | Type | Description |
|---|---|---|---|
| 1 | Customer ID | String | Unique referrer identifier |
| 2 | First Name | String | Referrer first name |
| 3 | Last Name | String | Referrer last name |
| 4 | Email | String | Referrer email address |
| 5 | Phone | String | Referrer phone number |
| 6 | Category | Enum | `Standard Customers`, `Realtor Partners`, `Strategic Partners`, `Uncategorized` |
| 7 | Property Address | String | Referrer's property address |
| 8 | Friendly Referral Token | String | Human-readable, URL-safe token (e.g., `HKQVT5W3N2XZ`) |
| 9 | Internal Secure ID | UUID | Internal correlation ID (UUID v4) |
| 10 | Referral Link | URL | Full referral URL (e.g., `https://ref.example.com/?ref=TOKEN`) |
| 11 | QR Drive Link | URL | Google Drive link to the QR code image |
| 12 | Link Generated | Boolean | `true` if referral link has been generated |
| 13 | QR Generated | Boolean | `true` if QR code has been generated |
| 14 | Welcome Email Sent | Boolean | `true` if welcome email has been sent |
| 15 | Status | Enum | `Invited`, `Link Clicked`, `Lead Submitted`, `Qualified`, `Converted`, `Lost` |
| 16 | Referral Count | Number | Total prospects referred by this referrer |
| 17 | Conversion Count | Number | Prospects with status `Won` |
| 18 | Conversion Rate | Number | `Conversion Count / Referral Count` |

#### Prospects Sheet (23 columns)

| # | Column | Type | Description |
|---|---|---|---|
| 1 | Submission ID | String | Unique ID (format: `SUB-XXXXXXXX`) |
| 2 | Timestamp | Date | When the submission was received |
| 3 | Friendly Referral Token | String | Token from the referral URL |
| 4 | Internal Secure ID | UUID | Looked up from the referrer record |
| 5 | Ref Customer ID | String | Referring customer's ID |
| 6 | Ref First Name | String | Referring customer's first name |
| 7 | Ref Last Name | String | Referring customer's last name |
| 8 | Prospect First Name | String | Submitted prospect first name |
| 9 | Prospect Last Name | String | Submitted prospect last name |
| 10 | Prospect Email | String | Submitted email (lowercased, trimmed) |
| 11 | Prospect Phone | String | Submitted phone number |
| 12 | Property Address | String | Property address for the referral |
| 13 | Comments | String | Free-text comments |
| 14 | Status | Enum | `Submitted`, `Throttled`, `Confirmed`, `Qualified`, `Won`, `Lost`, `Closed` |
| 15 | Confirmation Email Sent | Boolean | `true` if confirmation email was sent |
| 16 | Follow-Up 1 Sent | Boolean | `true` if first follow-up was sent |
| 17 | Follow-Up 2 Sent | Boolean | `true` if second follow-up was sent |
| 18 | Webhook Posted | Boolean | `true` if webhook was fired (Phase 2) |
| 19 | Reward Status | Enum | `None`, `Pending`, `Issued`, `Redeemed` |
| 20 | Reward Issued | Boolean | `true` if reward was issued |
| 21 | Reward Notification Sent | Boolean | `true` if referrer was notified of reward |
| 22 | Duplicate Check Result | Enum | `Clean`, `Hard Duplicate`, `Soft Flag` |
| 23 | Suspicious Flags | String | Free-text for flagged patterns |

---

### Configs Workbook (per client)

#### Config Sheet (13 columns — row 1: headers, row 2: values)

| # | Column | Default | Description |
|---|---|---|---|
| 1 | Base URL | *(empty)* | Client's referral page URL |
| 2 | Batch Size | `500` | Max rows per batch run |
| 3 | Token Length | `12` | Length of friendly tokens |
| 4 | Throttle Hours | `24` | Hours before same email can re-submit |
| 5 | QR Image Size | `300` | QR code image dimensions (px) |
| 6 | Environment | `DEV` | Deployment environment |
| 7 | Follow-Up Enabled | `true` | Whether follow-up emails are active |
| 8 | Follow-Up 1 Days | `3` | Days after referral for first follow-up |
| 9 | Follow-Up 1 Subject | *(empty)* | First follow-up email subject |
| 10 | Follow-Up 1 Body | *(empty)* | First follow-up email body |
| 11 | Follow-Up 2 Days | `7` | Days for second follow-up |
| 12 | Follow-Up 2 Subject | *(empty)* | Second follow-up email subject |
| 13 | Follow-Up 2 Body | *(empty)* | Second follow-up email body |

#### Lookup Lists Sheet (2 columns)

Pre-seeded with 5 enum lists:
- Referral Lifecycle Status
- Customer Category
- Prospect Status
- Reward Status
- Duplicate Result

#### Dashboard Sheet (3 columns)

| Column | Description |
|---|---|
| Section | KPI group name (`KPIs`, `Leaderboard`) |
| Metric | Metric name (e.g., `Total Referrers`, `Active Links`) |
| Formula | Computed value (populated by `refreshDashboardForClient`) |

---

### Email Settings Workbook (per client)

#### Templates Sheet (7 columns)

| # | Column | Description |
|---|---|---|
| 1 | Template Code | Unique key (e.g., `welcome`, `confirmation`, `followup1`, `followup2`) |
| 2 | Subject | Email subject line with merge variables |
| 3 | Preheader | Email preheader text |
| 4 | HTML Body | Full HTML body with merge variables |
| 5 | Enabled | Boolean — disabled templates cannot be sent |
| 6 | Audience | `referrer` or `prospect` |
| 7 | Trigger Event | Event that triggers this template |

**Pre-seeded templates:**
1. `welcome` — Sent to referrers when links are generated
2. `confirmation` — Sent to prospects after valid submission
3. `followup1` — 3-day referrer follow-up
4. `followup2` — 7-day referrer follow-up

#### Merge Variables Sheet (3 columns)

9 pre-defined variables: `{{company_name}}`, `{{referrer_first_name}}`, `{{referrer_full_name}}`, `{{prospect_first_name}}`, `{{prospect_full_name}}`, `{{referral_link}}`, `{{qr_image_url}}`, `{{submission_id}}`, `{{property_address}}`

#### Brand Settings Sheet (9 columns)

| Column | Description |
|---|---|
| Company Name | Business name |
| From Email | Sender email address |
| Reply-To | Reply-to address |
| Phone | Business phone |
| Website | Business website URL |
| Logo URL | Logo image URL |
| Social Facebook | Facebook URL |
| Social Instagram | Instagram URL |
| Social Nextdoor | Nextdoor URL |

---

### Logs Workbook (per client)

#### System Log Sheet (9 columns)

| # | Column | Description |
|---|---|---|
| 1 | Log ID | UUID-based short ID |
| 2 | Timestamp | When the event occurred |
| 3 | Script Name | Which function ran |
| 4 | Status | `Success`, `Warning`, `Error`, `Partial`, `Skipped`, `Info` |
| 5 | Rows Processed | Count of successfully processed rows |
| 6 | Rows Skipped | Count of skipped rows |
| 7 | Errors | Error count |
| 8 | Completion Time | Duration in seconds |
| 9 | Notes | Free-text context |

#### Errors Sheet (6 columns)

| # | Column | Description |
|---|---|---|
| 1 | Timestamp | When the error occurred |
| 2 | Script Name | Which function errored |
| 3 | Row Number | Which sheet row caused the error |
| 4 | Customer ID | Related customer/submission ID |
| 5 | Reason | Error message |
| 6 | Payload | Request payload or token that caused the error |

#### Trigger Audit Sheet (7 columns)

| # | Column | Description |
|---|---|---|
| 1 | Trigger ID | Unique trigger identifier |
| 2 | Timestamp | When the trigger fired |
| 3 | Trigger Type | Type of trigger |
| 4 | Client ID | Which client was affected |
| 5 | Status | Trigger execution status |
| 6 | Rows Processed | Rows handled by the trigger |
| 7 | Notes | Context notes |

#### Job Status Sheet (10 columns)

| # | Column | Description |
|---|---|---|
| 1 | Job ID | Unique ID (format: `JOB-XXXXXXXX`) |
| 2 | Job Type | e.g., `Generate Referral Links`, `Send Welcome Emails`, `Generate QR Codes` |
| 3 | Status | `Running`, `Complete`, `Error` |
| 4 | Total Rows | Total rows to process |
| 5 | Processed Rows | Successfully processed count |
| 6 | Skipped Rows | Skipped count |
| 7 | Errors | Error count |
| 8 | Started At | Job start timestamp |
| 9 | Updated At | Last progress update timestamp |
| 10 | Notes | Progress notes (e.g., `Processing row 15 of 50`) |

---

## 4. User Flows

### 4.1 Client Onboarding Flow

```mermaid
sequenceDiagram
    actor Admin
    participant Menu as Sendly Engine Menu
    participant Main as Main.js
    participant Setup as Setup.js
    participant Registry as RegistryService
    participant Drive as Google Drive
    participant Sheets as Google Sheets

    Admin->>Menu: Click "Onboard New Client"
    Menu->>Main: showOnboardDialog()
    Main->>Admin: Prompt for Client ID
    Admin->>Main: Enter Client ID
    Main->>Admin: Prompt for Client Name
    Admin->>Main: Enter Client Name
    Main->>Setup: onboardClient(clientId, clientName)
    
    Setup->>Setup: provisionClientWorkspaceForClient()
    Setup->>Drive: Create workspace folder under onboarding root
    Setup->>Registry: Update status → "Setup In Progress"
    
    Setup->>Setup: masterSetupForClient()
    Setup->>Registry: validateExecutionContext()
    Setup->>Drive: Create 4 QR category subfolders
    Setup->>Sheets: Create "Sendly - Master Data" workbook
    Setup->>Sheets: Create "Sendly - Configs" workbook
    Setup->>Sheets: Create "Sendly - Email Settings" workbook
    Setup->>Sheets: Create "Sendly - Logs" workbook
    Setup->>Sheets: Seed headers for all 14 sheets
    Setup->>Sheets: Seed default configs, templates, lookup lists
    Setup->>Registry: Update status → "Ready for Onboarding"
    Setup->>Registry: Save all 4 workbook IDs
    Setup->>Setup: verifySetupForClient_()
    Setup->>Main: Set CLIENT_ID in Script Properties
    Main->>Admin: Alert "✅ Client is now active and ready"
```

### 4.2 Referral Link Generation Flow

```mermaid
sequenceDiagram
    actor Admin
    participant Main as Main.js
    participant Security as SecurityService
    participant Referral as ReferralService
    participant Sheet as Referrers Sheet
    participant Job as JobService
    participant Log as LogService

    Admin->>Main: Click "Generate Referral Links"
    Main->>Main: dispatchMenuAction('generateReferralLinks')
    Main->>Security: validateAdminEmail(clientId, email)
    Main->>Referral: generateReferralLinksForClient(ctx)
    
    Referral->>Job: startJob(ctx, 'Generate Referral Links', totalRows)
    
    loop For each referrer row (up to batch size)
        alt Already has link
            Referral->>Referral: Skip (increment skipped)
        else Needs link
            Referral->>Referral: generateFriendlyReferralToken()
            
            loop Up to 5 collision retries
                Referral->>Sheet: tokenExistsForClient()?
                alt Token collision
                    Referral->>Referral: Regenerate token
                else Clean
                    Note over Referral: Use this token
                end
            end
            
            Referral->>Referral: generateInternalSecureId()
            Referral->>Referral: buildReferralUrl(ctx, token)
            Referral->>Sheet: Write token, secure ID, URL, status="Invited"
        end
        
        alt Every 10 rows
            Referral->>Job: updateJobProgress()
        end
        
        alt Timeout guard (270s)
            Referral->>Job: updateJobProgress("Timeout guard triggered")
            Note over Referral: Break loop
        end
    end
    
    Referral->>Job: completeJob()
    Referral->>Log: logSystemEvent(status='Success')
```

### 4.3 QR Code Generation Flow

```mermaid
sequenceDiagram
    actor Admin
    participant QR as QRService
    participant Sheet as Referrers Sheet
    participant API1 as api.qrserver.com
    participant API2 as quickchart.io
    participant Drive as Google Drive
    participant Job as JobService

    Admin->>QR: generateQRCodesForClient(ctx)
    QR->>Job: startJob(ctx, 'Generate QR Codes', totalRows)
    
    loop For each referrer with link but no QR
        QR->>API1: fetch QR PNG for referral URL
        
        alt Primary API succeeds
            API1-->>QR: PNG image blob
        else Primary API fails
            QR->>API2: fetch QR PNG (fallback)
            alt Fallback succeeds
                API2-->>QR: PNG image blob
            else Both fail
                QR->>QR: Log error, skip row
            end
        end
        
        QR->>QR: getCategoryQRFolder(ctx, category)
        QR->>Drive: Upload PNG to category subfolder
        QR->>Sheet: Write Drive URL, set QR Generated = true
        
        alt Every 5 rows
            QR->>Job: updateJobProgress()
        end
    end
    
    QR->>Job: completeJob()
```

### 4.4 Welcome Email Flow

```mermaid
sequenceDiagram
    participant Log as LogService
    participant Email as EmailService
    participant Sheet as Referrers Sheet
    participant Config as ConfigService
    participant Gmail as Gmail
    participant Job as JobService

    Log->>Job: startJob(ctx, 'Send Welcome Emails', totalRows)
    
    loop For each referrer not yet emailed
        Log->>Gmail: Check remaining daily quota
        
        alt Quota exhausted
            Log->>Job: updateJobProgress("Quota exhausted")
            Note over Log: Break — trigger resumes tomorrow at 8am
        end
        
        alt Timeout guard (270s)
            Log->>Job: updateJobProgress("Timeout guard")
            Note over Log: Break loop
        end
        
        Log->>Email: sendWelcomeEmailForClient(ctx, customerId)
        Email->>Config: renderTemplate('welcome', mergeData)
        Email->>Config: getBrandSettings(ctx) for From/Reply-To
        Email->>Gmail: GmailApp.sendEmail()
        Email->>Sheet: markWelcomeEmailSent(customerId)
        
        alt Every 5 emails
            Log->>Job: updateJobProgress()
        end
    end
    
    Log->>Job: completeJob()
```

### 4.5 Prospect Submission Flow

```mermaid
sequenceDiagram
    participant Caller as Intake System
    participant Prospect as ProspectService
    participant Security as SecurityService
    participant Validation as ValidationService
    participant Referrer as Referrers Sheet
    participant Sheet as Prospects Sheet
    participant Log as LogService

    Caller->>Prospect: registerProspect(ctx, payload)
    
    Prospect->>Security: sanitizeSubmission(payload)
    Note over Security: Strip formula-injection prefixes
    
    Prospect->>Validation: validateProspectSubmission(payload)
    Note over Validation: Check 5 required fields + email format + phone format
    
    alt Token provided
        Prospect->>Security: tokenExistsForClient(ctx, token)?
        alt Token invalid
            Security->>Log: logSecurityEvent("Invalid referral token")
            Security-->>Caller: throw Error("Invalid referral token")
        end
    end
    
    Prospect->>Security: checkThrottleWindowForClient(ctx, email)
    
    alt Email submitted within throttle window
        Prospect->>Sheet: Append row with Status = "Throttled"
        Prospect-->>Caller: Return submission ID (no confirmation email)
    else Outside throttle window
        Prospect->>Referrer: Look up referrer by token
        Note over Prospect: Resolve Ref Customer ID, names, secure ID
        
        Prospect->>Security: checkDuplicateProspectForClient(ctx, payload)
        Note over Security: Check email → Hard Duplicate<br/>Check phone → Hard Duplicate<br/>Check address → Soft Flag
        
        Prospect->>Sheet: Append full 23-column row with Status = "Submitted"
        Prospect-->>Caller: Return submission ID
    end
```

### 4.6 Dashboard Refresh Flow

```mermaid
sequenceDiagram
    participant Log as LogService
    participant Ref as Referrers Sheet
    participant Pro as Prospects Sheet
    participant Dash as Dashboard Sheet

    Log->>Ref: Load all referrer data
    Log->>Pro: Load all prospect data
    
    loop For each referrer
        Log->>Pro: Count prospects matching Ref Customer ID
        Log->>Pro: Count prospects with Status = "Won"
        Log->>Ref: Write Referral Count, Conversion Count, Conversion Rate
    end
    
    Log->>Log: Calculate KPIs
    Note over Log: Total Referrers, Active Links, Submissions This Month
    Log->>Dash: Write KPI values to C2:C4
```

---

## 5. Business Logic Deep-Dive

### 5.1 Token Generation

The friendly referral token is generated from UUID entropy for URL safety and human readability:

```
Charset: ABCDEFGHJKLMNPQRSTUVWXYZ23456789
         (no 0, O, 1, I, L to avoid ambiguity)

Algorithm:
1. Generate a UUID, strip hyphens → 32 hex chars
2. Walk the hex string 2 chars at a time
3. Parse each pair as a hex byte → mod by charset length
4. Pick the character at that index
5. Stop when token reaches configured length (default: 12)
```

**Collision handling:** Before assigning a token, the system checks `tokenExistsForClient()`. If a collision is detected, it regenerates up to **5 times**. After 5 collisions, the row is skipped and an error is logged.

### 5.2 Batch Processing & Timeout Guards

All batch operations (link generation, QR codes, emails) share a common pattern:

1. **Job tracking** — `startJob()` at the beginning, `updateJobProgress()` periodically, `completeJob()` or `failJob()` at the end
2. **Batch size limit** — Configurable (default: 500 rows per run)
3. **Timeout guard** — Checks `new Date() - start > 270000` (270 seconds = 4.5 minutes) to stay safely under Google's 6-minute execution limit
4. **Idempotent skipping** — Rows with existing processed flags are skipped, making reruns safe
5. **Progress updates** — Every 5-10 rows, job progress is flushed to the `Job Status` sheet so the sidebar can display live progress
6. **Quota awareness** — Email operations additionally check `MailApp.getRemainingDailyQuota()` and stop gracefully when quota runs out

### 5.3 Throttle Window

Prevents spam by rate-limiting submissions per email address:

```
Window = configurable "Throttle Hours" (default: 24)

For each existing prospect row:
  if row.email == submission.email
    AND (now - row.timestamp) < windowMs
  → THROTTLE the submission
```

Throttled submissions are **still recorded** in the Prospects sheet with status `Throttled`, but no confirmation email is sent. This preserves an audit trail while preventing abuse.

### 5.4 Duplicate Detection

Three-tier duplicate check with escalating severity:

| Priority | Field Checked | Result if Match Found |
|---|---|---|
| 1 | Prospect Email | `Hard Duplicate` |
| 2 | Prospect Phone | `Hard Duplicate` |
| 3 | Property Address | `Soft Flag` (only if tiers 1-2 are `Clean`) |

The result is written to the `Duplicate Check Result` column. Duplicate submissions are **not blocked** — they are recorded with the appropriate flag for manual review.

### 5.5 Input Sanitization

All text inputs are sanitized before processing to prevent **spreadsheet formula injection**:

```javascript
// If input starts with =, +, -, or @, prepend a single quote
if (/^[=+\-@]/.test(text)) return "'" + text;
```

This prevents malicious inputs like `=IMPORTRANGE(...)` from executing as formulas when written to Google Sheets. The `sanitizeSubmission()` function applies this to every string field in the payload.

### 5.6 Admin Security Model

Before any menu action executes, `dispatchMenuAction()` enforces admin identity verification:

```mermaid
graph TD
    A[Menu Action Clicked] --> B{CLIENT_ID set?}
    B -->|No| C[Alert: No active client]
    B -->|Yes| D[Get current user email]
    D --> E{Email resolvable?}
    E -->|No| F[Alert: Cannot verify identity]
    E -->|Yes| G[validateAdminEmail]
    G --> H{Email in allowlist?}
    H -->|No| I[Alert: Access denied]
    H -->|Yes| J[Execute action]
```

The full `validateExecutionContext()` check (used during setup operations) adds 3 more layers:

1. **Folder match** — The script's folder ID must match the registry record
2. **Lifecycle state** — The client must be in an allowed state (e.g., `Active`, `Setup In Progress`)
3. **Library version** — The running script version must match the approved version in the registry

### 5.7 Job Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> Running: startJob()
    Running --> Running: updateJobProgress()
    Running --> Complete: completeJob()
    Running --> Error: failJob()
    Complete --> [*]
    Error --> [*]
```

- Job IDs follow the format `JOB-XXXXXXXX` (8 hex chars from UUID)
- The current job ID is stored in `CURRENT_JOB_ID` script property during execution
- `completeJob()` and `failJob()` both delete the `CURRENT_JOB_ID` property
- The sidebar polls `getCurrentJobStatus()` (returns the last row in the Job Status sheet) every 5 seconds

### 5.8 Email Quota Management

Gmail has a daily sending limit. The system handles this at two levels:

1. **Pre-batch check** — `checkGmailQuota_()` logs a warning when quota drops below 50 and returns `false` when it hits 0
2. **Mid-batch check** — During welcome email sending, quota is checked before each email. If exhausted:
   - Job progress is updated with "Quota exhausted" note
   - The batch stops gracefully
   - A daily trigger at 8am (`resumeWelcomeEmailsTrigger`) resumes the batch the next day
   - Because the `Welcome Email Sent` flag is set per-row, the resumed batch skips already-sent emails

---

## 6. Testing Architecture

### Overview

The `0408/` codebase has a dual-layer testing strategy:

1. **TestSupport.js** (inside `0408/`) — A live sandbox system that runs inside Google Apps Script, resetting real spreadsheets to known fixture states and executing scenarios against live GAS APIs
2. **Vitest harness** (inside `tests/0408/`) — A local test suite that creates an in-memory simulation of the Google Apps Script environment, allowing fast, offline, deterministic testing

### TestSupport.js — Live Sandbox

This 877-line file provides the following capabilities:

#### Fixtures

Pre-defined client + data states embedded in `TEST_FIXTURES_`:

| Fixture Name | Description |
|---|---|
| `base-client` | Empty client with no referrers or prospects |
| `submission.valid-clean` | Client with 1 active referrer, no prospects |
| `submission.throttled-repeat` | Client with 1 referrer and 1 recent prospect (triggers throttle) |
| `submission.invalid-token` | Client with no referrers (any token will be invalid) |
| `admin.unauthorized-menu` | Client with session email set to a non-admin address |

#### Scenarios

Pre-defined test cases embedded in `TEST_SCENARIOS_`:

| Scenario Name | Function | Expected Outcome |
|---|---|---|
| `submission.valid-clean` | `registerProspect` | Returns `SUB-00000001`, adds 1 prospect row |
| `submission.throttled-repeat` | `registerProspect` | Returns `SUB-00000002`, adds 1 throttled row |
| `submission.invalid-token` | `registerProspect` | Throws "Invalid referral token", adds 1 error row |
| `admin.unauthorized-menu` | `dispatchMenuAction` | Returns `undefined`, no sheet changes |

#### Key Functions

- `testResetSandbox(fixtureName)` — Resets all workbooks to the named fixture state
- `testRunScenario(scenarioName, payloadJson)` — Resets sandbox, runs the scenario function, captures before/after state, returns a full report
- `testExportWorkbookState()` — Snapshots all workbook contents as structured JSON
- `testExportEventTrace()` — Returns all recorded test events

#### Safety Guard

All test functions require the `SENDLY_TEST_MODE` script property to be set to `true`/`1`/`yes`/`on`. This prevents accidental execution against production data.

### Vitest Harness — Local Testing

Located in `tests/0408/`, the Vitest test suite uses an in-memory Apps Script harness to simulate the GAS environment locally.

#### Harness Architecture

[apps-script-harness.ts](file:///f:/Sendly/tests/0408/helpers/apps-script-harness.ts) — Creates a complete in-memory simulation of:
- `SpreadsheetApp` — In-memory spreadsheets with real row/column operations
- `PropertiesService` — In-memory key-value store
- `DriveApp` — Stubbed file/folder operations
- `MailApp` / `GmailApp` — Stubbed email with quota tracking
- `UrlFetchApp` — Stubbed HTTP with configurable responses
- `Session` — Configurable active/effective user emails
- `Utilities` — Deterministic UUID generation with optional sequence override
- `ScriptApp` — Stubbed trigger management

The harness loads all `0408/*.js` files into a Node.js `vm` context, allowing the real GAS code to run against simulated APIs.

#### Helper Modules

| File | Purpose |
|---|---|
| [event-trace.ts](file:///f:/Sendly/tests/0408/helpers/event-trace.ts) | Captures and queries recorded test events |
| [run-scenario.ts](file:///f:/Sendly/tests/0408/helpers/run-scenario.ts) | Runs a named scenario with before/after diffing |
| [sheet-diff.ts](file:///f:/Sendly/tests/0408/helpers/sheet-diff.ts) | Computes added rows and changed cells between snapshots |
| [sheet-snapshot.ts](file:///f:/Sendly/tests/0408/helpers/sheet-snapshot.ts) | Captures sheet state as structured objects |

#### Scenario Catalog

[shared-catalog.ts](file:///f:/Sendly/tests/0408/scenarios/shared-catalog.ts) extracts `TEST_FIXTURES_` and `TEST_SCENARIOS_` from `TestSupport.js` using `vm.runInContext()`, ensuring the Vitest scenarios stay in sync with the live sandbox definitions.

#### Test Files

| File | What It Tests |
|---|---|
| [prospect-flow.test.ts](file:///f:/Sendly/tests/0408/prospect-flow.test.ts) | Prospect registration, invalid token rejection, throttle behavior, email flag flipping |
| [referral-service.test.ts](file:///f:/Sendly/tests/0408/referral-service.test.ts) | Token generation, URL building, collision detection, batch link generation with job tracking |
| [scenario-runner.test.ts](file:///f:/Sendly/tests/0408/scenario-runner.test.ts) | Scenario execution and result shape validation |
| [scenario-catalog.test.ts](file:///f:/Sendly/tests/0408/scenario-catalog.test.ts) | Catalog loading and scenario definition integrity |
| [validation-security.test.ts](file:///f:/Sendly/tests/0408/validation-security.test.ts) | Input sanitization, field validation, admin email checks |
| [setup-admin-ops.test.ts](file:///f:/Sendly/tests/0408/setup-admin-ops.test.ts) | Onboarding flow, workspace provisioning, setup verification |
| [registry-runtime.test.ts](file:///f:/Sendly/tests/0408/registry-runtime.test.ts) | Registry CRUD, lifecycle validation, audit logging |
| [sheet-config-context.test.ts](file:///f:/Sendly/tests/0408/sheet-config-context.test.ts) | Config read/write, client context resolution, workbook role mapping |
| [sheet-observability.test.ts](file:///f:/Sendly/tests/0408/sheet-observability.test.ts) | System log, error log, job status operations |
| [harness-observability.test.ts](file:///f:/Sendly/tests/0408/harness-observability.test.ts) | Harness internal behavior: event tracing, workbook state export |
| [harness-smoke.test.ts](file:///f:/Sendly/tests/0408/harness-smoke.test.ts) | Basic harness health check |
| [live-runner.test.ts](file:///f:/Sendly/tests/0408/live-runner.test.ts) | Live sandbox scenario execution (requires GAS credentials) |
| [live-sandbox-config.test.ts](file:///f:/Sendly/tests/0408/live-sandbox-config.test.ts) | Live sandbox configuration validation |
| [live-support.test.ts](file:///f:/Sendly/tests/0408/live-support.test.ts) | Live TestSupport function availability |
| [artifact-writer.test.ts](file:///f:/Sendly/tests/0408/artifact-writer.test.ts) | Test artifact file generation |

---

## 8. Design Constraints

### Distinct-by-Submission-ID Invariant

Under multi-row property submissions (see `registerProspectWithProperties`), a single prospect submission writes **one row per property**, all sharing the same `Submission ID`. This means raw row counts no longer equal submission counts.

**Any code that counts, iterates, or aggregates submissions MUST use distinct `Submission ID` values, not raw rows.** Failing to do so will inflate referral counts, send duplicate emails, or issue multiple rewards for a single submission.

**Already implemented:**
- `refreshDashboardForClient` ([LogService.js](file:///f:/Sendly/0408/LogService.js)) — Uses `Set`-based distinct counting for `referralCount`, `conversionCount`, and `submissionsThisMonth`
- `markConfirmationEmailSent` ([ProspectService.js](file:///f:/Sendly/0408/ProspectService.js)) — Uses `findAllRowsByKey` to fan out across all rows for a submission, then marks all of them
- `sendProspectConfirmationForClient` ([EmailService.js](file:///f:/Sendly/0408/EmailService.js)) — Sends exactly one email per submission (reads primary row via `getProspectBySubmissionId`'s first-match behavior)

**Must be respected by future processors:**

The following scaffolding columns have no live processor code today. Whoever builds processors for them **must iterate distinct Submission IDs**, not raw rows:

| Column | Status |
|---|---|
| Follow-Up 1 Sent | No processor — Phase 2 |
| Follow-Up 2 Sent | No processor — Phase 2 |
| Webhook Posted | No processor — Phase 2 |
| Reward Status | No processor — Phase 2 |
| Reward Issued | No processor — Phase 2 |
| Reward Notification Sent | No processor — Phase 2 |

> [!WARNING]
> If a future processor iterates raw rows instead of distinct Submission IDs, a 3-property submission would trigger 3 follow-up emails, 3 webhook posts, or 3 reward issuances. Use `Set` on `Submission ID` as shown in `refreshDashboardForClient`.

---

## Appendix: Script Properties Reference

| Property Key | Description | Set By |
|---|---|---|
| `MASTER_REGISTRY_ID` | Spreadsheet ID of the Master Registry | Manual setup |
| `ONBOARDING_ROOT_FOLDER_ID` | Drive folder where new client workspaces are created | Manual setup |
| `SENDLY_APPS_SCRIPT_URL` | Deployed Apps Script web app `/exec` URL used by client workbook shims | Manual setup |
| `ENVIRONMENT` | Current environment (`DEV`, `sandbox`, `production`) | Setup / manual |
| `APPROVED_LIBRARY_VERSION` | Version lock for security validation | Manual setup |
| `CLIENT_ID` | Currently active client ID | `masterSetupForClient()` |
| `CLIENT_NAME` | Currently active client name | `masterSetupForClient()` |
| `PRIMARY_FOLDER_ID` | Active client's Drive workspace folder | `masterSetupForClient()` |
| `MASTER_DATA_ID` | Active client's Master Data workbook ID | `masterSetupForClient()` |
| `CONFIGS_ID` | Active client's Configs workbook ID | `masterSetupForClient()` |
| `EMAIL_SETTINGS_ID` | Active client's Email Settings workbook ID | `masterSetupForClient()` |
| `LOGS_ID` | Active client's Logs workbook ID | `masterSetupForClient()` |
| `CURRENT_JOB_ID` | ID of the currently running job | `startJob()` / cleared by `completeJob()`/`failJob()` |
| `TRIGGER_CLIENT_ID` | Client ID used by scheduled triggers | `installApprovedTriggers()` |
| `SENDLY_TEST_MODE` | Enables TestSupport sandbox operations | Manual (test only) |
