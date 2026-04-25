/**
 * Live E2E — Google Sheets Reader (Service Account)
 *
 * Uses the Google Sheets REST API with service-account credentials to read
 * the Prospects sheet of a client workbook directly — without going through
 * GAS. This lets us assert every column after a live submission and catch
 * schema drift before it reaches production.
 *
 * Credentials come from the same env vars used by the Next.js web app:
 *   GOOGLE_SERVICE_ACCOUNT_EMAIL
 *   GOOGLE_SERVICE_ACCOUNT_KEY   (PEM key with \n escaped as \\n)
 *
 * JWT signed with native Node.js `crypto` (no additional dependencies).
 *
 * @see docs/testing/live-integration-test-plan.md §3.22
 * @see 0408/ProspectService.js registerProspectWithProperties
 */

import { createSign } from "node:crypto";

/** The Prospects sheet column headers in the order GAS writes them.
 *  Derived from 0408/ProspectService.js lines 119-153.
 *  Index is 0-based within the data row array. */
export const PROSPECTS_COLUMNS = [
  "Submission ID",          // 0  col A
  "Timestamp",              // 1  col B
  "Friendly Referral Token",// 2  col C
  "Internal Secure ID",     // 3  col D
  "Ref Customer ID",        // 4  col E
  "Ref First Name",         // 5  col F
  "Ref Last Name",          // 6  col G
  "Prospect First Name",    // 7  col H
  "Prospect Last Name",     // 8  col I
  "Prospect Email",         // 9  col J
  "Prospect Phone",         // 10 col K
  "Property Address",       // 11 col L
  "Comments",               // 12 col M
  "Status",                 // 13 col N
  "Confirmation Email Sent",// 14 col O
  "Follow-Up 1 Sent",       // 15 col P
  "Follow-Up 2 Sent",       // 16 col Q
  "Webhook Posted",         // 17 col R
  "Reward Status",          // 18 col S
  "Reward Issued",          // 19 col T
  "Reward Notification Sent",//20 col U
  "Duplicate Check Result", // 21 col V
  "Suspicious Flags",       // 22 col W
  "Property Type",          // 23 col X
  "Property Index",         // 24 col Y
  "Is Primary Protest",     // 25 col Z
  "Mailing Address",        // 26 col AA
  "Submitter Role",         // 27 col AB
  "Terms Agreed At",        // 28 col AC
  "Idempotency Key",        // 29 col AD
  "Source IP Hash",         // 30 col AE
  "Request Fingerprint",    // 31 col AF
  "Self-Reported Referral", // 32 col AG
] as const;

export type ProspectRow = Record<typeof PROSPECTS_COLUMNS[number], string | boolean | number | Date | null>;

// ──────────────────────────────────────────────────────────────────────────────
// OAuth token via service account (JWT → access_token)
// Built with native Node.js crypto — no external dependencies required.
// ──────────────────────────────────────────────────────────────────────────────

function base64url(input: string | Buffer): string {
  const buf = typeof input === "string" ? Buffer.from(input) : input;
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}

function buildServiceAccountJwt(email: string, pemKey: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(
    JSON.stringify({
      iss: email,
      scope: "https://www.googleapis.com/auth/spreadsheets.readonly",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    })
  );
  const signingInput = `${header}.${claims}`;
  const signer = createSign("RSA-SHA256");
  signer.update(signingInput);
  const sig = base64url(signer.sign(pemKey));
  return `${signingInput}.${sig}`;
}

let _cachedAccessToken: string | null = null;
let _tokenExpiry = 0;

async function getServiceAccountAccessToken(): Promise<string> {
  if (_cachedAccessToken && Date.now() < _tokenExpiry) {
    return _cachedAccessToken;
  }

  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const keyRaw = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;

  if (!email || !keyRaw) {
    throw new Error(
      "Missing GOOGLE_SERVICE_ACCOUNT_EMAIL or GOOGLE_SERVICE_ACCOUNT_KEY — " +
      "cannot read sheet row for assertion"
    );
  }

  // The key is stored with literal \\n in the env; convert to real newlines.
  const pemKey = keyRaw.replace(/\\n/g, "\n");
  const jwt = buildServiceAccountJwt(email, pemKey);

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Service account token error (${res.status}): ${text}`);
  }

  const data = (await res.json()) as { access_token: string; expires_in: number };
  _cachedAccessToken = data.access_token;
  _tokenExpiry = Date.now() + (data.expires_in - 60) * 1000;
  return _cachedAccessToken;
}

// ──────────────────────────────────────────────────────────────────────────────
// Sheets API helpers
// ──────────────────────────────────────────────────────────────────────────────

/**
 * Read all values from a named sheet tab in the given spreadsheet.
 * Returns rows as string[][] (first row = headers).
 */
export async function readSheetValues(
  spreadsheetId: string,
  sheetName: string
): Promise<string[][]> {
  const token = await getServiceAccountAccessToken();
  const range = encodeURIComponent(`${sheetName}!A:AH`); // wide enough for all prospect columns
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Sheets API error (${res.status}): ${text}`);
  }

  const data = (await res.json()) as { values?: string[][] };
  return data.values ?? [];
}

/**
 * Poll the Prospects sheet until a row containing `submissionId` appears,
 * or until the timeout elapses.
 *
 * Returns the found row as a column-keyed object, or throws if not found.
 */
export async function waitForProspectRow(
  spreadsheetId: string,
  sheetName: string,
  submissionId: string,
  opts: { pollIntervalMs?: number; timeoutMs?: number } = {}
): Promise<ProspectRow> {
  const { pollIntervalMs = 3000, timeoutMs = 30_000 } = opts;
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const rows = await readSheetValues(spreadsheetId, sheetName);
    if (rows.length < 2) {
      await sleep(pollIntervalMs);
      continue;
    }

    const headers = rows[0] as string[];
    for (let i = 1; i < rows.length; i++) {
      const rowArr = rows[i];
      if (rowArr[0] === submissionId) {
        // Map into a header-keyed object
        const obj: Record<string, string | null> = {};
        headers.forEach((h, idx) => {
          obj[h] = rowArr[idx] ?? null;
        });
        return obj as unknown as ProspectRow;
      }
    }

    await sleep(pollIntervalMs);
  }

  throw new Error(
    `Timed out waiting for submissionId=${submissionId} in ` +
    `spreadsheet ${spreadsheetId} sheet "${sheetName}" (${timeoutMs}ms)`
  );
}

/**
 * Find all rows matching a submissionId (multi-property submissions
 * write multiple rows with the same submissionId).
 */
export async function findAllProspectRows(
  spreadsheetId: string,
  sheetName: string,
  submissionId: string,
  opts: { pollIntervalMs?: number; timeoutMs?: number } = {}
): Promise<ProspectRow[]> {
  const { pollIntervalMs = 3000, timeoutMs = 30_000 } = opts;
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const rows = await readSheetValues(spreadsheetId, sheetName);
    if (rows.length < 2) {
      await sleep(pollIntervalMs);
      continue;
    }

    const headers = rows[0] as string[];
    const matches: ProspectRow[] = [];

    for (let i = 1; i < rows.length; i++) {
      const rowArr = rows[i];
      if (rowArr[0] === submissionId) {
        const obj: Record<string, string | null> = {};
        headers.forEach((h, idx) => {
          obj[h] = rowArr[idx] ?? null;
        });
        matches.push(obj as unknown as ProspectRow);
      }
    }

    if (matches.length > 0) return matches;
    await sleep(pollIntervalMs);
  }

  throw new Error(
    `Timed out waiting for submissionId=${submissionId} rows in ` +
    `spreadsheet ${spreadsheetId} sheet "${sheetName}" (${timeoutMs}ms)`
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ──────────────────────────────────────────────────────────────────────────────
// Column audit helper
// ──────────────────────────────────────────────────────────────────────────────

/**
 * Assert that the given row has every column defined in PROSPECTS_COLUMNS,
 * returning a list of any columns names that are missing from the sheet header.
 * The test caller should `expect(missing).toHaveLength(0)`.
 */
export function findMissingColumns(row: ProspectRow): string[] {
  return PROSPECTS_COLUMNS.filter((col) => !(col in row));
}
