# Sendly Referral Engine — Client Setup Guide

> **Version:** Phase 1 (April 2026)
> **Audience:** System owner / administrator deploying to their own Google account
> **Time Required:** ~15 minutes

---

## Prerequisites

Before you begin, make sure you have:

- [ ] A Google account (this will be the **owner** account for the engine)
- [ ] [Node.js](https://nodejs.org/) v18+ installed
- [ ] [clasp](https://github.com/google/clasp) installed globally:
  ```bash
  npm install -g @google/clasp
  ```
- [ ] The `0408/` folder containing all the Sendly engine source files

---

## Step 1 — Log in to clasp

Open a terminal and authenticate clasp with **your** Google account:

```bash
clasp login
```

A browser window will open. Sign in with the Google account you want to own the engine, and grant the requested permissions.

---

## Step 2 — Create the Host Spreadsheet

1. Go to [Google Sheets](https://sheets.google.com) and create a new spreadsheet
2. Name it **"Sendly Engine Host"** (or any name you prefer)
3. Keep this tab open — you'll need it in the next step

---

## Step 3 — Create a Bound Script Project

From your terminal, navigate to the `0408/` folder:

```bash
cd 0408
```

Create a new Apps Script project **bound** to your host spreadsheet:

```bash
clasp create --type sheets --title "Sendly Engine" --parentId "YOUR_SPREADSHEET_ID"
```

> **How to find your Spreadsheet ID:**
> Open your spreadsheet. The URL looks like:
> `https://docs.google.com/spreadsheets/d/`**`1AbCdEfGhIjKlMnOpQrStUvWxYz`**`/edit`
> The bold part is your Spreadsheet ID.

This will create a `.clasp.json` file in the `0408/` folder. **Replace** the existing `.clasp.json` with the one that was just generated — it contains your new script ID.

---

## Step 4 — Push the Code

Push all the engine files to your new script project:

```bash
clasp push
```

You should see all `.js`, `.html`, and `.json` files being uploaded. Verify with:

```bash
clasp open
```

This opens the Apps Script editor in your browser. Confirm all files are present (Code.js, Main.js, Setup.js, etc.).

---

## Step 5 — Enable Required Google APIs

Two Google APIs must be enabled for the engine to function:

### 5a — Google Apps Script API

1. Go to: https://script.google.com/home/usersettings
2. Turn **ON** the "Google Apps Script API"

### 5b — Apps Script API (for Client Shim auto-deployment)

1. Go to the [Google Cloud Console](https://console.cloud.google.com/)
2. Select the Cloud project linked to your Apps Script (or create a new one)
3. Navigate to **APIs & Services → Library**
4. Search for **"Apps Script API"** and click **Enable**

> **To link a Cloud project to your script:**
> In the Apps Script editor → **Project Settings** (gear icon) → Under "Google Cloud Platform (GCP) Project", click **Change project** and enter your GCP project number.

---

## Step 6 — Create the Master Registry Spreadsheet

1. Go to [Google Sheets](https://sheets.google.com) and create a new spreadsheet
2. Name it **"Sendly Master Registry"**
3. Create two tabs (sheets) inside it:
   - **Client Registry** — with these column headers in row 1:
     ```
     Client ID | Client Name | Primary Admin Email | Backup Admin Emails | Primary Folder ID | Environment | Lifecycle Status | Feature Flags | Approved Library Version | Intake Domain | Master Data ID | Configs ID | Email Settings ID | Logs ID | Setup Date | Last Activity | Notes
     ```
   - **Audit Log** — with these column headers in row 1:
     ```
     Timestamp | Event Type | Actor Email | Client ID | Previous State | New State | Details
     ```
4. Copy the **Spreadsheet ID** of this registry (from the URL, same as Step 3)

---

## Step 7 — Create the Onboarding Root Folder

1. Go to [Google Drive](https://drive.google.com)
2. Create a new folder named **"Sendly Clients"** (or any name you prefer)
3. This folder will contain all client workbook folders created during onboarding
4. Copy the **Folder ID** from the URL:
   > `https://drive.google.com/drive/folders/`**`1AbCdEfGhIjKlMnOpQrStUvWxYz`**
   > The bold part is your Folder ID.

---

## Step 8 — Set Script Properties

In the Apps Script editor:

1. Click the **gear icon** (⚙️ Project Settings) in the left sidebar
2. Scroll down to **Script Properties**
3. Click **Edit script properties** and add the following:

| Property | Value | Notes |
|:---------|:------|:------|
| `MASTER_REGISTRY_ID` | *(Spreadsheet ID from Step 6)* | Links the engine to your registry |
| `ONBOARDING_ROOT_FOLDER_ID` | *(Folder ID from Step 7)* | Where client folders are created |
| `APPROVED_LIBRARY_VERSION` | `1` | Version control for the engine |
| `ENVIRONMENT` | `PROD` | Use `sandbox` only for testing |
| `SENDLY_SIGNING_SECRET` | *(see below)* | HMAC signing key for API security |

### Generating the Signing Secret

The `SENDLY_SIGNING_SECRET` is a random secret key used to sign and verify all API requests. Generate a strong one:

**Option A — Using a terminal:**
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

**Option B — Using an online generator:**
Go to https://randomkeygen.com/ and copy a "Fort Knox" password.

> ⚠️ **Important:** This secret must be kept private. Anyone with this secret can forge API requests. Store it securely and never share it in emails or chat.

---

## Step 9 — Deploy as Web App

The engine needs a public web app URL for the referral form intake (`doPost`) and config endpoint (`doGet`).

1. In the Apps Script editor, click **Deploy → New deployment**
2. Click the gear icon next to "Select type" → choose **Web app**
3. Configure:
   - **Description:** `Sendly Engine v1`
   - **Execute as:** `Me` (your email)
   - **Who has access:** `Anyone`
4. Click **Deploy**
5. **Copy the Web app URL** — it looks like:
   ```
   https://script.google.com/macros/s/AKfycbx.../exec
   ```

> ⚠️ **You will need this URL in the next step and for the referral form configuration.**

---

## Step 10 — Set the Web App URL Property

Go back to **Script Properties** (Step 8) and add one more:

| Property | Value |
|:---------|:------|
| `SENDLY_APPS_SCRIPT_URL` | *(the `/exec` URL from Step 9)* |

This is used during client onboarding to auto-deploy the client shim menu into client workbooks.

---

## Step 11 — Authorize the Script (First Run)

The first time any function runs, Google will ask you to authorize it.

1. In the Apps Script editor, select the function **`onOpen`** from the dropdown
2. Click **Run** (▶️)
3. A dialog will appear: **"Authorization Required"** → Click **Review Permissions**
4. Select your Google account
5. You may see **"Google hasn't verified this app"** → Click **Advanced → Go to Sendly Engine (unsafe)**
6. Click **Allow**

The script now has permission to access Sheets, Drive, Mail, and Triggers.

---

## Step 12 — Onboard Your First Client

1. Open the **Sendly Engine Host** spreadsheet (from Step 2)
2. Refresh the page — you should see a **"Sendly Engine"** menu in the toolbar
3. Click **Sendly Engine → Onboard New Client**
4. Enter a **Client ID** (e.g., `client-001`)
5. Enter a **Client Name** (e.g., `Acme Corp`)
6. The engine will:
   - Create a folder in your Onboarding Root
   - Create 4 workbooks (Master Data, Configs, Email Settings, Logs)
   - Seed all sheets with headers and defaults
   - Add Legend tabs to all workbooks
   - Share workbooks with the client's admin email
   - Auto-deploy the Client Shim menu into the Master Data workbook
   - Set the client status to **Active**
7. You should see: `✅ Client client-001 (Acme Corp) is now active and ready.`

---

## Step 13 — Install Scheduled Triggers

1. From the **Sendly Engine** menu, click **Install Triggers**
2. This sets up automated daily jobs:
   - **6:00 AM** — Resume referral link generation
   - **7:00 AM** — Resume QR code generation
   - **8:00 AM** — Resume welcome email sending
   - **9:00 AM** — Run scheduled follow-ups
   - **Weekly** — System log backup

---

## Step 14 — Verify Everything Works

Run through this checklist:

- [ ] Open the **Sendly Engine Host** spreadsheet → **Sendly Engine** menu appears
- [ ] **Sendly Engine → Verify Setup** → shows all green checks
- [ ] **Sendly Engine → Show Live Dashboard** → sidebar opens with KPI cards
- [ ] Open the **client's Master Data** workbook → **Sendly** menu appears (from the client shim)
- [ ] Client's **Sendly → Dashboard** → sidebar shows live KPIs
- [ ] Check the **Master Registry** → Client Registry tab shows the new client with `Active` status
- [ ] Check the **Audit Log** tab → shows `SETUP_COMPLETE` entry

---

## Updating the Code Later

When you receive code updates, the process is simple:

```bash
cd 0408
clasp push
```

After pushing, if there are new scopes or features:

1. **Re-deploy the Web App:**
   - **Deploy → Manage deployments → Edit (pencil icon)**
   - Update the version description → **Deploy**

> ⚠️ **Important:** After updating, you must create a **new version** of the deployment for changes to the `doPost`/`doGet` endpoints to take effect. The `/exec` URL stays the same, but the underlying code is updated.

---

## Script Properties Reference

| Property | Required | Description |
|:---------|:---------|:------------|
| `MASTER_REGISTRY_ID` | ✅ Yes | Spreadsheet ID of the Master Registry |
| `ONBOARDING_ROOT_FOLDER_ID` | ✅ Yes | Drive folder ID where client folders are created |
| `APPROVED_LIBRARY_VERSION` | ✅ Yes | Version number (set to `1`) |
| `ENVIRONMENT` | ✅ Yes | `PROD` or `sandbox` |
| `SENDLY_SIGNING_SECRET` | ✅ Yes | HMAC signing key — generate a random 64-character hex string |
| `SENDLY_APPS_SCRIPT_URL` | ✅ Yes | Your deployed `/exec` web app URL |
| `CLIENT_ID` | Auto | Set automatically during onboarding |
| `CLIENT_NAME` | Auto | Set automatically during onboarding |
| `PRIMARY_FOLDER_ID` | Auto | Set automatically during onboarding |
| `MASTER_DATA_ID` | Auto | Set automatically during onboarding |
| `CONFIGS_ID` | Auto | Set automatically during onboarding |
| `EMAIL_SETTINGS_ID` | Auto | Set automatically during onboarding |
| `LOGS_ID` | Auto | Set automatically during onboarding |

---

## Troubleshooting

### "MASTER_REGISTRY_ID is not configured"
→ You forgot to set the `MASTER_REGISTRY_ID` script property. See Step 8.

### "Authorization required" every time
→ Open the script editor, run `onOpen`, and complete the OAuth consent flow. See Step 11.

### Client shim not appearing in the client workbook
→ Make sure the **Apps Script API** is enabled (Step 5b) and `SENDLY_APPS_SCRIPT_URL` is set (Step 10). Check the Errors sheet in the Logs workbook for details.

### "Refusing to use test signing secret in non-sandbox environment"
→ You're using the test secret `sendly-phase-c-test-secret` with `ENVIRONMENT=PROD`. Generate a real signing secret (Step 8).

### Menu actions return "Access denied"
→ The logged-in user's email must match the `Primary Admin Email` or `Backup Admin Emails` in the Client Registry row for that client.

### doPost returns "Missing request body" or "Invalid signature"
→ The referral form must send HMAC-signed envelopes using the same `SENDLY_SIGNING_SECRET`. Share the secret with your web app configuration (never expose it client-side).

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                    YOUR GOOGLE ACCOUNT                       │
│                                                              │
│  ┌──────────────────┐    ┌──────────────────────────────┐   │
│  │ Sendly Engine     │    │ Sendly Master Registry       │   │
│  │ Host Spreadsheet  │    │  ├─ Client Registry          │   │
│  │ (Bound Script)    │◄──►│  ├─ Audit Log                │   │
│  │                   │    │  └─ Token Index               │   │
│  └──────┬───────────┘    └──────────────────────────────┘   │
│         │                                                    │
│         │  creates during onboarding                         │
│         ▼                                                    │
│  ┌──────────────────────────────────────┐                   │
│  │ Client Folder (per client)           │                   │
│  │  ├─ Master Data  ← Client Shim Menu  │                   │
│  │  ├─ Configs                           │                   │
│  │  ├─ Email Settings                    │                   │
│  │  └─ Logs                              │                   │
│  └──────────────────────────────────────┘                   │
│                                                              │
└──────────────────────────┬──────────────────────────────────┘
                           │
                    Web App (doPost / doGet)
                           │
                ┌──────────▼──────────┐
                │  Public Referral     │
                │  Form (Vercel)       │
                │  sends signed        │
                │  HMAC envelopes      │
                └─────────────────────┘
```

---

## Support

If you run into any issues not covered here, check:

1. **Errors sheet** in the client's Logs workbook — runtime errors are logged here
2. **Audit Log** tab in the Master Registry — all lifecycle and security events
3. **Execution log** in the Apps Script editor → **Executions** (left sidebar)
