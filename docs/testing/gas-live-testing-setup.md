# Google Apps Script Live Testing Setup Guide

Step-by-step guide for setting up live testing against a real Google Apps Script project from a local Node.js test runner. This uses the Apps Script Execution API to call functions remotely and capture their output.

This guide is project-agnostic and can be reused for any GAS project.

---

## Prerequisites

- Node.js 18+ installed
- A Google account
- Access to [Google Cloud Console](https://console.cloud.google.com)
- `@google/clasp` installed globally: `npm install -g @google/clasp`

---

## Part 1: Google Cloud Platform Setup

### 1.1 Create a GCP project

1. Go to [console.cloud.google.com](https://console.cloud.google.com)
2. Click the project dropdown at the top bar and select **New Project**
3. Name it anything (e.g. `my-gas-testing`)
4. Note the **Project Number** (numeric, on the dashboard) — you will need it later

### 1.2 Enable the Apps Script API

1. Go to **APIs & Services > Library** (left sidebar)
2. Search for **Apps Script API**
3. Click it, then click **Enable**

### 1.3 Configure the OAuth consent screen

1. Go to **APIs & Services > OAuth consent screen**
2. Choose **External** (or **Internal** if you have a Google Workspace org)
3. Fill in:
   - App name: anything (e.g. `GAS Test Runner`)
   - User support email: your email
   - Developer contact: your email
4. Click **Save and Continue**
5. On the **Scopes** page, click **Add or Remove Scopes** and add:
   - `https://www.googleapis.com/auth/spreadsheets`
   - `https://www.googleapis.com/auth/drive`
   - `https://www.googleapis.com/auth/script.projects`
   - `https://www.googleapis.com/auth/script.deployments`
   - `https://www.googleapis.com/auth/script.external_request`
   - `https://www.googleapis.com/auth/script.scriptapp`
   - `https://www.googleapis.com/auth/gmail.send` (only if your script sends email)
   - `https://www.googleapis.com/auth/userinfo.email`
6. Click **Save and Continue**
7. On the **Test users** page, add your Google account email
8. Click **Save and Continue**, then **Back to Dashboard**

### 1.4 Create OAuth credentials

1. Go to **APIs & Services > Credentials**
2. Click **Create Credentials > OAuth client ID**
3. Application type: **Desktop app**
4. Name: anything (e.g. `gas-test-runner`)
5. Click **Create**
6. Click **Download JSON** — save this file as `creds_json.json` in your project root
7. **Add `creds_json.json` to `.gitignore`** — never commit credentials

---

## Part 2: Apps Script Project Setup

### 2.1 Create a sandbox workbook and script

1. Go to [Google Sheets](https://sheets.google.com) and create a **new spreadsheet**
2. Note the **Spreadsheet ID** from the URL: `docs.google.com/spreadsheets/d/<THIS_ID>/edit`
3. Go to **Extensions > Apps Script** to create an attached script project
4. Note the **Script ID** from the script editor URL: `script.google.com/d/<THIS_ID>/edit`

### 2.2 Link the GCP project to the script

1. In the Apps Script editor, click the **gear icon** (Project Settings)
2. Under **Google Cloud Platform (GCP) Project**, click **Change project**
3. Enter your GCP **Project Number** (the numeric ID from step 1.1, not the project ID string)
4. Click **Set project**

### 2.3 Create an API-executable deployment

1. In the Apps Script editor, click **Deploy > New deployment**
2. Click the gear icon next to "Select type" and choose **API Executable**
3. Description: anything (e.g. `test-runner`)
4. Click **Deploy**
5. You do not need the deployment URL — the Execution API uses the script ID directly

### 2.4 Add script properties

1. In the Apps Script editor, go to **Project Settings** (gear icon)
2. Scroll to **Script Properties**
3. Add any properties your script needs at runtime (e.g. spreadsheet IDs, config flags, test mode toggles)

### 2.5 Create required sheets

If your script expects named sheets in the workbook (e.g. `getSheetByName("Config")`), create all of them in the sandbox spreadsheet before running any tests. The test runner typically seeds headers and data but does not create sheets.

### 2.6 Push your source code to the sandbox

Use `clasp` to push your GAS source files to the sandbox script project:

```bash
# Login to clasp (basic push/pull access)
npx clasp login

# From a staging directory with a .clasp.json pointing to the sandbox script ID:
npx clasp push --force
```

Or if your test runner handles staging and pushing automatically (like Sendly's `push-0408-sandbox.mjs`), this step happens automatically.

---

## Part 3: Local Authentication

### 3.1 Login with clasp (for push/pull)

```bash
npx clasp login --creds creds_json.json
```

This opens a browser window. Sign in with your Google account and approve access. This gives `clasp` permission to push/pull code to the script project.

### 3.2 Authorize for the Execution API

`clasp login` does **not** request the `spreadsheets` or `drive` scopes. If your script uses `SpreadsheetApp`, `DriveApp`, or other services, `clasp run` will fail with a permissions error.

You need a separate OAuth flow that requests the full set of scopes. If your project has a sandbox auth script (like Sendly's `scripts/testing/sandbox-auth.mjs`), run it:

```bash
node scripts/testing/sandbox-auth.mjs
```

This opens a browser for consent with the full scope list. The refresh token is saved to `~/.clasprc.json`.

If you do not have a sandbox auth script, you can create a minimal one. The key steps are:

1. Read `client_id` and `client_secret` from `creds_json.json`
2. Open an OAuth2 authorization URL with the required scopes and `access_type=offline` and `prompt=consent`
3. Listen on a local HTTP server for the redirect with the authorization code
4. Exchange the code for tokens via `https://oauth2.googleapis.com/token`
5. Save the `refresh_token` somewhere persistent (e.g. `~/.clasprc.json` or a local config file)

### 3.3 Verify authentication works

Test that you can call a function in your script:

```js
// Quick test (Node.js)
const response = await fetch("https://oauth2.googleapis.com/token", {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({
    client_id: "<your_client_id>",
    client_secret: "<your_client_secret>",
    refresh_token: "<your_refresh_token>",
    grant_type: "refresh_token"
  })
});
const { access_token } = await response.json();

const result = await fetch(
  `https://script.googleapis.com/v1/scripts/<SCRIPT_ID>:run`,
  {
    method: "POST",
    headers: {
      Authorization: `Bearer ${access_token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      function: "myTestFunction",
      parameters: [],
      devMode: true
    })
  }
);
console.log(await result.json());
```

---

## Part 4: Calling the Execution API

### 4.1 API endpoint

```
POST https://script.googleapis.com/v1/scripts/{scriptId}:run
```

### 4.2 Request body

```json
{
  "function": "functionName",
  "parameters": ["arg1", "arg2"],
  "devMode": true
}
```

- `devMode: true` runs the latest saved code (not the deployed version)
- `parameters` is a JSON array of arguments passed to the function

### 4.3 Response

Success:
```json
{
  "done": true,
  "response": {
    "@type": "type.googleapis.com/google.apps.script.v1.ExecutionResponse",
    "result": { ... }
  }
}
```

Error:
```json
{
  "done": true,
  "error": {
    "details": [{
      "errorMessage": "Some error",
      "errorType": "Exception",
      "scriptStackTraceElements": [
        { "function": "myFunction", "lineNumber": 42 }
      ]
    }]
  }
}
```

### 4.4 Why not use `clasp run`?

`clasp run` (alias `clasp run-function`) calls the same Execution API, but the OAuth token it uses only includes clasp's built-in scopes (`drive.file`, `drive.metadata.readonly`, `script.projects`, etc.). It does **not** include `spreadsheets` or `drive`.

If your script calls `SpreadsheetApp.openById()`, `DriveApp`, or similar services, `clasp run` will fail with:

```
Exception: You do not have permission to call SpreadsheetApp.openById.
Required permissions: https://www.googleapis.com/auth/spreadsheets
```

The fix is to call the Execution API directly using a token that includes the required scopes, as described in Part 3.2.

### 4.5 Windows-specific notes

On Windows, `spawnSync("npx.cmd", ...)` and `spawnSync("clasp.cmd", ...)` throw `EINVAL` errors. Two workarounds:

1. **Use `shell: true`** — but this breaks JSON arguments because `cmd.exe` strips double quotes
2. **Call clasp's Node entry point directly** — find it via `where clasp.cmd`, read the `.cmd` file to extract the path (typically `<npm_prefix>/node_modules/@google/clasp/build/src/index.js`), then call `spawnSync(process.execPath, [entryPoint, ...args])` without `shell`

The recommended approach for test runners is to bypass `clasp run` entirely and call the Execution API via `fetch` as shown in Part 4.

---

## Troubleshooting

### "Project settings not found"
`clasp` commands need to run from a directory containing `.clasp.json` with the `scriptId`. Make sure your staging directory has it.

### "MASTER_REGISTRY_ID is not configured" (or similar)
Your script expects certain script properties. Add them in **Project Settings > Script Properties** in the Apps Script editor.

### "Cannot read properties of null (reading 'getRange')"
A `getSheetByName()` call returned null. The sheet name doesn't exist in the workbook or is misspelled. Create the missing sheet with the exact name.

### "You do not have permission to call SpreadsheetApp.openById"
Your OAuth token doesn't include the `spreadsheets` scope. Re-authorize with the full scope list (Part 3.2).

### Token refresh returns "invalid_scope"
The refresh token was issued with a narrower scope set. You cannot expand scopes on an existing token. Run the full OAuth consent flow again with `prompt=consent` to get a new refresh token with the right scopes.

### `spawnSync EINVAL` on Windows
Use `shell: true` or call the Node entry point directly. See Part 4.5.

### "Exception: Authorization is required to perform that action"
The script needs to be authorized interactively once. Open the Apps Script editor, select any function, and click **Run**. Approve the permissions dialog. After that, the Execution API can call functions without interactive consent.

---

## Summary Checklist

- [ ] GCP project created with Apps Script API enabled
- [ ] OAuth consent screen configured with required scopes
- [ ] OAuth Desktop credentials created and downloaded as `creds_json.json`
- [ ] `creds_json.json` added to `.gitignore`
- [ ] Sandbox spreadsheet created with all required sheets
- [ ] Apps Script project created and linked to the GCP project
- [ ] API-executable deployment created
- [ ] Script properties added
- [ ] `clasp login --creds creds_json.json` completed
- [ ] Sandbox auth flow completed (for spreadsheets/drive scopes)
- [ ] Script authorized interactively once from the editor
- [ ] Test function call via Execution API returns expected result
