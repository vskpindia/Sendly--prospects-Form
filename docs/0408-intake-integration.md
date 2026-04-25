# Integration: Web Intake Form ↔ 0408 Referral Engine

> This document maps how the existing web-based referral intake form (`apps/web/`) connects — and where it **diverges** — from the canonical `0408/` Apps Script engine. It provides a concrete plan for bringing the two systems into alignment so that the `0408/` folder serves as the single source of truth.

---

## 1. System Overview

The Sendly platform has two independent subsystems that must work together:

| System | Location | Runtime | Deployed To | Purpose |
|---|---|---|---|---|
| **Apps Script Engine** | `0408/` | Google Apps Script (V8) | Google Apps Script | Admin ops, referrer management, token gen, QR codes, email, dashboard, job tracking |
| **Web Intake Form** | `apps/web/` | Next.js (React + Node) | Vercel | Public-facing prospect submission, fraud challenge, bot filtering |

```mermaid
graph LR
    subgraph "Public Internet"
        USER["Prospect with<br/>Referral Link"]
    end

    subgraph "Vercel (apps/web)"
        PAGE["page.tsx<br/>Token validation + form render"]
        FORM["ReferralForm.tsx<br/>Intake form UI"]
        ROUTE["POST /api/referrals/submit<br/>Request guards"]
        SERVICE["submitProspect()<br/>Orchestration"]
        TV["TokenValidator<br/>adapter"]
        PW["ProspectWriter<br/>adapter"]
        CQ["ConfirmationQueue<br/>adapter"]
        FC["FraudChallengeVerifier<br/>adapter"]
    end

    subgraph "Google Workspace (0408)"
        REF_SHEET["Referrers Sheet<br/>(Master Data)"]
        PROS_SHEET["Prospects Sheet<br/>(Master Data)"]
        GAS["Apps Script Engine<br/>registerProspect()"]
        EMAIL_BATCH["Confirmation Email<br/>Batch Job"]
    end

    USER -->|"/?ref=TOKEN"| PAGE
    PAGE --> FORM
    FORM -->|"POST JSON"| ROUTE
    ROUTE --> SERVICE
    SERVICE --> FC
    SERVICE --> TV
    TV -->|"Google Sheets API"| REF_SHEET
    SERVICE --> PW
    PW -->|"Google Sheets API"| PROS_SHEET
    SERVICE --> CQ
    EMAIL_BATCH -->|"Reads pending"| PROS_SHEET
```

---

## 2. Current Data Flow (How It Works Today)

### Web Intake Path (`apps/web/`)

1. **Prospect visits** `https://domain.com/?ref=TOKEN1234`
2. **`page.tsx`** validates token format (regex), loads public config (company name, form intro), renders `ReferralForm`
3. **`ReferralForm.tsx`** collects: name, email, phone, mailing address, property address, primary protest flag, additional properties, submitter role, self-reported referral, terms agreement, Turnstile challenge token, honeypot field
4. **`POST /api/referrals/submit`** — Request guards check origin, payload size, rate limiting
5. **`submitProspect()`** orchestrates:
   - Parse + validate via `submissionSchema` (shared package)
   - Build request metadata (IP hash, fingerprint, idempotency key)
   - Bot check (honeypot)
   - Fraud challenge verification (Turnstile)
   - Token validation against Referrers sheet via Google Sheets API
   - Sign private append request (HMAC)
   - Write prospect row(s) via `GoogleSheetsProspectWriter` → writes to **"Submissions"** sheet
   - Enqueue confirmation (no-op in live mode — GAS batch picks it up)

### Apps Script Path (`0408/`)

The `registerProspect()` function in `0408/ProspectService.js` provides a parallel path:
1. Sanitize submission (formula injection)
2. Validate required fields + email + phone
3. Validate referral token exists
4. Check throttle window
5. Look up referrer details from token
6. Duplicate check (email, phone, address)
7. Write 23-column row to **"Prospects"** sheet
8. Return submission ID

---

## 3. Critical Mismatches

### 3.1 Different Target Sheets

| | Web App (`apps/web/`) | Apps Script (`0408/`) |
|---|---|---|
| **Sheet Name** | `Submissions` | `Prospects` |
| **Column Count** | 29 columns (A–AC) | 23 columns (A–W) |

> [!CAUTION]
> The web app writes to a **different sheet** (`Submissions`) than the Apps Script engine expects (`Prospects`). The two systems are writing to disconnected locations. Dashboard refresh, referral counting, and email confirmations in `0408/` only read from `Prospects`.

### 3.2 Different Column Schemas

The web app uses the `prospectSheetContract` from `@sendly/shared`, while the Apps Script uses the schema defined in `Setup.js → seedHeaders_()`. These schemas diverge significantly:

| Web App (`Submissions`) | Apps Script (`Prospects`) | Notes |
|---|---|---|
| `Submission ID` | `Submission ID` | ✅ Same concept, different format (`sub-xxx` vs `SUB-XXXXXXXX`) |
| `Received At` | `Timestamp` | ⚠️ Different name |
| `Referral Token` | `Friendly Referral Token` | ⚠️ Different name |
| `Referrer ID` | `Ref Customer ID` | ⚠️ Different name |
| `Referrer Name` | `Ref First Name` + `Ref Last Name` | ❌ Web uses single field; GAS uses separate first/last |
| `Prospect Name` | `Prospect First Name` + `Prospect Last Name` | ❌ **Web uses single `name` field; GAS expects first + last** |
| `Prospect Email` | `Prospect Email` | ✅ Match |
| `Prospect Phone` | `Prospect Phone` | ✅ Match |
| `Mailing Address` | *(not present)* | ❌ **Web-only field** |
| `Property Address` | `Property Address` | ✅ Match |
| `Property Type` | *(not present)* | ❌ **Web-only field** (Primary/Additional) |
| `Is Primary Protest` | *(not present)* | ❌ **Web-only field** |
| `Submitter Role` | *(not present)* | ❌ **Web-only field** |
| `Self-Reported Referral` | *(not present)* | ❌ **Web-only field** |
| `Terms Agreed At` | *(not present)* | ❌ **Web-only field** |
| `Idempotency Key` | *(not present)* | ❌ **Web-only field** |
| `Dedupe Fingerprint` | *(not present)* | ❌ Web builds household key; GAS does in-line dedup |
| `Submission Status` | `Status` | ⚠️ Different name + different values |
| `Confirmation Status` | `Confirmation Email Sent` | ❌ Web uses enum (`Pending`/`Suppressed`/`NotQueued`); GAS uses boolean |
| `Confirmation Sent At` | *(not present)* | ❌ **Web-only field** |
| `Source IP Hash` | *(not present)* | ❌ **Web-only field** |
| `Device Signature` | *(not present)* | ❌ **Web-only field** |
| `Request Fingerprint` | *(not present)* | ❌ **Web-only field** |
| `Suspicious Flags` | `Suspicious Flags` | ✅ Match |
| `Requires Manual Review` | *(not present)* | ❌ **Web-only field** |
| `Normalized Email` | *(not present)* | ❌ Web normalizes; GAS doesn't store normalized |
| `Normalized Phone` | *(not present)* | ❌ Web normalizes; GAS doesn't store normalized |
| `Normalized Address` | *(not present)* | ❌ Web normalizes; GAS doesn't store normalized |
| `Household Key` | *(not present)* | ❌ **Web-only field** |
| *(not present)* | `Comments` | ❌ **GAS-only field** |
| *(not present)* | `Internal Secure ID` | ❌ **GAS-only field** |
| *(not present)* | `Follow-Up 1 Sent` | ❌ **GAS-only field** |
| *(not present)* | `Follow-Up 2 Sent` | ❌ **GAS-only field** |
| *(not present)* | `Webhook Posted` | ❌ **GAS-only field** |
| *(not present)* | `Reward Status` | ❌ **GAS-only field** |
| *(not present)* | `Reward Issued` | ❌ **GAS-only field** |
| *(not present)* | `Reward Notification Sent` | ❌ **GAS-only field** |
| *(not present)* | `Duplicate Check Result` | ❌ **GAS-only field** |

### 3.3 Different Name Handling

| | Web App | Apps Script |
|---|---|---|
| **Prospect Name** | Single `name` field | Separate `Prospect First Name` + `Prospect Last Name` |
| **Referrer Name** | Single `referrerName` | Separate `Ref First Name` + `Ref Last Name` |

The web form collects a single "Full Name" field. The `0408/` engine expects separate first and last name columns.

### 3.4 Additional Properties (Multi-Row)

The web app supports **multiple property addresses** through `additionalProperties[]`, writing one row per property with the same `Submission ID`. The `0408/` engine has no concept of multi-property submissions — it expects one row per prospect.

### 3.5 Different Status Enums

| | Web App | Apps Script |
|---|---|---|
| Submission Status | `Accepted`, `Duplicate`, `Throttled`, `InvalidToken`, `FailedChallenge`, `Rejected` | `Submitted`, `Throttled`, `Confirmed`, `Qualified`, `Won`, `Lost`, `Closed` |
| Confirmation Status | `Pending`, `Suppressed`, `NotQueued` | Boolean (`true`/`false`) |

### 3.6 Different Security Layers

| Check | Web App | Apps Script |
|---|---|---|
| Bot detection | Honeypot field | Not implemented |
| Fraud challenge | Cloudflare Turnstile | Not implemented |
| Rate limiting | In-memory per-IP (60s window) | Not implemented |
| HMAC signing | `signPrivateAppendRequest()` | Not implemented |
| IP/UA hashing | `buildSubmissionRequestMetadata()` | Not implemented |
| Idempotency | Key-based replay detection | Not implemented |
| Throttle | Email-based via submission policy | Email-based via `checkThrottleWindowForClient()` |
| Dedup | `normalizedEmail` column scan | Email + phone + address scan |
| Sanitization | `sanitizeSpreadsheetText()` in shared schema | `sanitizeInput()` in `SecurityService.js` |

### 3.7 Different Google Sheets Access

| | Web App | Apps Script |
|---|---|---|
| Authentication | Google Service Account JWT | Native GAS session (bound script) |
| API | Google Sheets REST API (`googleapis` npm) | `SpreadsheetApp` built-in |
| Sheet ID Source | `SENDLY_SHEET_ID` env var | `clientContext.masterDataId` from registry |
| Workbook Model | Single spreadsheet for reading + writing | Multi-workbook (Master Data, Configs, Email Settings, Logs) |

---

## 4. Integration Strategy

### Goal

Make the web intake form write **directly into the `0408/` data model** so that all downstream operations (dashboard refresh, email batch, job tracking, referral counting) work seamlessly on the data written by the web form.

### Recommended Approach: Adapt the Web Writer to the `0408/` Schema

Rather than modifying the battle-tested `0408/` engine to understand the web app's schema, **adapt the web app's `GoogleSheetsProspectWriter` to write rows that match the `0408/` Prospects sheet format**.

```mermaid
graph TD
    A["Web Form Submission"] --> B["submitProspect()"]
    B --> C["Validate + Fraud Check"]
    C --> D["Token Validation<br/>(reads 0408 Referrers sheet)"]
    D --> E["Adapted ProspectWriter"]
    E --> F["Write to Prospects sheet<br/>(0408 schema: 23+ cols)"]
    F --> G["0408 Engine reads Prospects"]
    G --> H["Dashboard Refresh"]
    G --> I["Confirmation Email Batch"]
    G --> J["Referral Count Update"]
```

### Changes Required

#### 4.1 Target Sheet: `Submissions` → `Prospects`

Change `GoogleSheetsProspectWriter.sheetName` from `"Submissions"` to `"Prospects"`.

#### 4.2 Column Schema Alignment

The writer's `buildRow()` method must produce a row matching the 0408 Prospects header:

```
Submission ID | Timestamp | Friendly Referral Token | Internal Secure ID |
Ref Customer ID | Ref First Name | Ref Last Name |
Prospect First Name | Prospect Last Name |
Prospect Email | Prospect Phone | Property Address | Comments |
Status | Confirmation Email Sent |
Follow-Up 1 Sent | Follow-Up 2 Sent | Webhook Posted |
Reward Status | Reward Issued | Reward Notification Sent |
Duplicate Check Result | Suspicious Flags
```

**Field mapping from web payload → 0408 columns:**

| 0408 Column | Source from Web Payload | Transformation |
|---|---|---|
| Submission ID | Generated `SUB-XXXXXXXX` | Change format from `sub-xxx-xxx` to `SUB-XXXXXXXX` |
| Timestamp | `new Date()` | Direct |
| Friendly Referral Token | `input.referralToken` | Direct |
| Internal Secure ID | `tokenResult.referrerId` → lookup `Internal Secure ID` | Requires additional sheet read |
| Ref Customer ID | `tokenResult.referrerId` | Direct (already resolved via `TokenValidator`) |
| Ref First Name | `tokenResult.referrerName` | Split on space → first part |
| Ref Last Name | `tokenResult.referrerName` | Split on space → remaining parts |
| Prospect First Name | `input.name` | Split on space → first part |
| Prospect Last Name | `input.name` | Split on space → remaining parts |
| Prospect Email | `input.email` | Lowercase + trim |
| Prospect Phone | `input.phone` | Direct |
| Property Address | `input.propertyAddress` | Direct |
| Comments | `input.selfReportedReferral` or concat extra context | Map self-reported referral + any comments |
| Status | `"Submitted"` | Hardcode (0408 engine uses this value) |
| Confirmation Email Sent | `false` | Boolean (0408 convention) |
| Follow-Up 1 Sent | `false` | Boolean |
| Follow-Up 2 Sent | `false` | Boolean |
| Webhook Posted | `false` | Boolean |
| Reward Status | `"None"` | String |
| Reward Issued | `false` | Boolean |
| Reward Notification Sent | `false` | Boolean |
| Duplicate Check Result | Result of dedup check | Map web dedup → `Clean`/`Hard Duplicate`/`Soft Flag` |
| Suspicious Flags | `input.sourceIpHash`, `input.requestFingerprint` | Concat fraud signals |

#### 4.3 Extend the 0408 Prospects Schema

To preserve the web app's richer data without losing the 0408 engine compatibility, **add new columns after column W** (column 23) in the Prospects sheet:

| New Column (24+) | Source | Purpose |
|---|---|---|
| Mailing Address | `input.mailingAddress` | Web form captures this |
| Property Type | `"Primary"` or `"Additional"` | Multi-property support |
| Is Primary Protest | `input.isPrimaryPropertyProtest` | Property tax protest context |
| Submitter Role | `input.submitterRole` | Legal role of submitter |
| Terms Agreed At | `input.termsAgreedAt` | Terms acceptance timestamp |
| Idempotency Key | `input.idempotencyKey` | Web replay detection |
| Source IP Hash | `input.sourceIpHash` | Fraud signal |
| Device Signature | `input.deviceSignature` | Fraud signal |
| Request Fingerprint | `input.requestFingerprint` | Fraud signal |
| Normalized Email | Normalized | For web dedup |
| Normalized Phone | Normalized | For web dedup |
| Normalized Address | Normalized | For web dedup |
| Household Key | Computed | For web dedup |
| Self-Reported Referral | `input.selfReportedReferral` | Optional referral attribution |
| Requires Manual Review | `""` | For fraud flagging |

This approach keeps **columns 1–23 fully compatible** with existing `0408/` code, while appending extra columns the engine can safely ignore.

#### 4.4 Submission ID Format

Change the web app's `generateSubmissionId()` to match the `0408/` convention:

```typescript
// Before
function generateSubmissionId() {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `sub-${ts}-${rand}`;
}

// After (matches 0408/ProspectService.js)
function generateSubmissionId() {
  const uuid = crypto.randomUUID().replace(/-/g, '');
  return `SUB-${uuid.slice(0, 8).toUpperCase()}`;
}
```

#### 4.5 Name Splitting

Add a utility to split the single `name` field:

```typescript
function splitName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/);
  return {
    firstName: parts[0] || '',
    lastName: parts.slice(1).join(' ') || ''
  };
}
```

#### 4.6 Multi-Property Handling

The 0408 engine expects one row per prospect. Two options:

**Option A (Recommended):** Write one row per property address (primary + each additional), all sharing the same `Submission ID`. Add a `Property Type` column (col 25) to distinguish primary vs additional. The `0408/` engine's `findRowByKey` and referral counting work on `Ref Customer ID`, so multiple rows with different property addresses will correctly count as multiple referrals.

**Option B:** Write only the primary property row to `Prospects`, and store additional properties in a separate "Additional Properties" sheet or in a JSON blob in the `Comments` column.

#### 4.7 Sheet ID Configuration

The web app currently uses `SENDLY_SHEET_ID` as a flat env var. To align with the `0408/` multi-workbook model:

| Env Var | Maps To | 0408 Equivalent |
|---|---|---|
| `SENDLY_SHEET_ID` | Master Data workbook | `clientContext.masterDataId` |
| `SENDLY_ADMIN_SHEET_ID` | *(currently used for Public Config)* | `clientContext.configsId` or `clientContext.emailSettingsId` |

Ensure `SENDLY_SHEET_ID` points to the **same spreadsheet** that the `0408/` engine created as "Sendly - Master Data" during `masterSetupForClient()`.

#### 4.8 Token Validator Alignment

The existing `GoogleSheetsTokenValidator` already reads from the `Referrers` sheet in the correct format. It reads columns A–H and matches against column H (Friendly Referral Token). This is **already compatible** with the `0408/` schema.

One improvement: also read column I (`Internal Secure ID`) so the web writer can populate that column in the Prospects row:

```typescript
// In GoogleSheetsTokenValidator.validate():
const internalSecureId = (rows[i][8] ?? "").toString().trim(); // Column I

return {
  formatValid: true,
  exists: true,
  referrerId: customerId,
  referrerName: referrerName || undefined,
  internalSecureId  // Add to TokenValidationResult interface
};
```

---

## 5. Integration Checklist

### Phase 1: Schema Alignment (Make It Work)

- [ ] Update `GoogleSheetsProspectWriter.sheetName` from `"Submissions"` to `"Prospects"`
- [ ] Rewrite `buildRow()` to produce 23+ columns matching the 0408 `seedHeaders_()` order
- [ ] Change `generateSubmissionId()` to produce `SUB-XXXXXXXX` format
- [ ] Add `splitName()` utility for prospect and referrer names
- [ ] Update `GoogleSheetsTokenValidator` to also return `internalSecureId`
- [ ] Update `TokenValidationResult` interface to include `internalSecureId`
- [ ] Update `0408/Setup.js → seedHeaders_()` to append web-specific columns (24–38) to the Prospects sheet
- [ ] Ensure `SENDLY_SHEET_ID` env var points to the 0408 Master Data workbook
- [ ] Update `@sendly/shared` `prospectSheetContract` to reflect the merged schema
- [ ] Update or remove the `GoogleSheetsPublicConfigProvider` to read from `Brand Settings` in the Email Settings workbook (or keep `Public Config` if it exists in the Configs workbook)

### Phase 2: Dedup + Throttle Alignment

- [ ] Map the web app's `evaluateSubmissionPolicy()` result to the 0408 `Duplicate Check Result` enum (`Clean`/`Hard Duplicate`/`Soft Flag`)
- [ ] Ensure the web app's throttle behavior writes status `"Throttled"` (matching 0408 convention)
- [ ] Verify that `checkThrottleWindowForClient()` in 0408 and `evaluateSubmissionPolicy()` in the web app produce consistent results for the same data

### Phase 3: Confirmation Email Path

- [ ] Confirm that the 0408 `sendProspectConfirmationForClient()` function correctly picks up rows written by the web app (it reads `Confirmation Email Sent = false`)
- [ ] Map the web app's `confirmationStatus: "Pending"` to the 0408 `Confirmation Email Sent: false` boolean
- [ ] Consider whether the `GoogleSheetsConfirmationQueue` needs to do anything beyond its current no-op (the 0408 batch already reads the Prospects sheet)

### Phase 4: End-to-End Testing

- [ ] Write a test that submits through the web form and verifies the row appears correctly in the 0408 Prospects sheet
- [ ] Verify that `refreshDashboardForClient()` correctly counts web-submitted prospects
- [ ] Verify that `sendProspectConfirmationForClient()` correctly sends emails for web-submitted prospects
- [ ] Verify that the 0408 sidebar displays web submissions in its KPIs

---

## 6. Environment Variables Reference (Integrated)

| Variable | Purpose | Where Used |
|---|---|---|
| `SENDLY_SHEET_ID` | Master Data workbook ID (must match 0408 `masterDataId`) | Web: token validator, prospect writer |
| `SENDLY_ADMIN_SHEET_ID` | Admin/config workbook ID (0408 `configsId` or `emailSettingsId`) | Web: public config provider |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | Service account for Sheets API access | Web: all Sheets adapters |
| `GOOGLE_SERVICE_ACCOUNT_KEY` | Service account private key | Web: all Sheets adapters |
| `SENDLY_SIGNING_SECRET` | HMAC secret for private append signing | Web: request signing |
| `SENDLY_SIGNING_KEY_ID` | HMAC key identifier | Web: request signing |
| `SENDLY_TURNSTILE_SECRET_KEY` | Cloudflare Turnstile server secret | Web: fraud challenge |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Cloudflare Turnstile client site key | Web: FraudChallengeField |
| `MASTER_REGISTRY_ID` | Master Registry spreadsheet ID | 0408: Script Properties |
| `ONBOARDING_ROOT_FOLDER_ID` | Drive folder for new workspaces | 0408: Script Properties |
| `CLIENT_ID` | Active client identifier | 0408: Script Properties |

> [!IMPORTANT]
> The Google Service Account used by the web app must have **Editor** access to the same Master Data workbook that the 0408 Apps Script engine operates on. Without this, the web writes will go to a different spreadsheet.

---

## 7. Architecture After Integration

```mermaid
graph TB
    subgraph "Public Internet"
        USER["Prospect"]
    end

    subgraph "Vercel"
        WEB["Web Intake Form<br/>Next.js"]
    end

    subgraph "Google Apps Script"
        GAS["0408 Engine<br/>Menu + Automation"]
    end

    subgraph "Google Workspace (Shared)"
        REG[("Master<br/>Registry")]
        MD[("Master Data<br/>Referrers + Prospects")]
        CFG[("Configs")]
        ES[("Email Settings")]
        LG[("Logs")]
        DRIVE[("Drive<br/>QR Codes")]
        GMAIL[("Gmail")]
    end

    USER -->|"Submit referral"| WEB
    WEB -->|"Google Sheets API<br/>(Service Account)"| MD

    GAS -->|"SpreadsheetApp<br/>(Bound Script)"| MD
    GAS -->|"Read/Write"| CFG
    GAS -->|"Read/Write"| ES
    GAS -->|"Read/Write"| LG
    GAS -->|"Read"| REG
    GAS -->|"Upload QR"| DRIVE
    GAS -->|"Send emails"| GMAIL

    WEB -.->|"Read only<br/>(Token validation)"| MD
    WEB -.->|"Read only<br/>(Public config)"| CFG
```

Both systems read and write to the **same** Master Data workbook. The web app writes prospect rows; the 0408 engine reads them for dashboard refresh, email confirmation, and referral counting. The 0408 engine also writes prospect rows via its own `registerProspect()` path (for any future non-web intake channels).
