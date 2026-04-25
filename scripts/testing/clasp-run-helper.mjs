/**
 * Calls the Apps Script Execution API directly using the OAuth credentials
 * from creds_json.json and the refresh token from ~/.clasprc.json.
 *
 * This bypasses `clasp run` which does not request the spreadsheets/drive
 * scopes needed for scripts that call SpreadsheetApp or DriveApp.
 */

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const SCOPES = [
  "https://www.googleapis.com/auth/spreadsheets",
  "https://www.googleapis.com/auth/drive",
  "https://www.googleapis.com/auth/script.external_request",
  "https://www.googleapis.com/auth/script.scriptapp",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/userinfo.email"
];

function loadCredentials(credsPath) {
  const raw = JSON.parse(readFileSync(credsPath, "utf8"));
  const installed = raw.installed ?? raw.web;
  if (!installed) throw new Error("Invalid credentials file");
  return installed;
}

function loadRefreshToken() {
  const rcPath = join(homedir(), ".clasprc.json");
  const rc = JSON.parse(readFileSync(rcPath, "utf8"));
  // Prefer the sandbox token (which has spreadsheets/drive scopes) over the default clasp token
  const token = rc.tokens?.sandbox ?? rc.tokens?.default ?? rc.token;
  if (!token?.refresh_token) {
    throw new Error(
      "No refresh token in ~/.clasprc.json. Run: node scripts/testing/sandbox-auth.mjs"
    );
  }
  return { refreshToken: token.refresh_token, clientId: token.client_id, clientSecret: token.client_secret };
}

let _cachedAccessToken = null;
let _tokenExpiry = 0;

async function getAccessToken(creds, tokenInfo) {
  if (_cachedAccessToken && Date.now() < _tokenExpiry) {
    return _cachedAccessToken;
  }

  // Use client_id/secret from the stored token if available (sandbox token stores its own)
  const clientId = tokenInfo.clientId ?? creds.client_id;
  const clientSecret = tokenInfo.clientSecret ?? creds.client_secret;

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: tokenInfo.refreshToken,
      grant_type: "refresh_token"
    })
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Token refresh failed (${response.status}): ${text}`);
  }

  const data = await response.json();
  _cachedAccessToken = data.access_token;
  _tokenExpiry = Date.now() + (data.expires_in - 60) * 1000;
  return _cachedAccessToken;
}

export async function runAppsScriptFunction({
  scriptId,
  functionName,
  params = [],
  credsPath = "creds_json.json",
  devMode = true
}) {
  const creds = loadCredentials(credsPath);
  const tokenInfo = loadRefreshToken();
  const accessToken = await getAccessToken(creds, tokenInfo);

  const url = `https://script.googleapis.com/v1/scripts/${scriptId}:run`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      function: functionName,
      parameters: params,
      devMode
    })
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Execution API error (${response.status}): ${text}`);
  }

  const result = await response.json();

  if (result.error) {
    const details = result.error.details?.[0];
    const scriptError = details?.errorMessage ?? result.error.message ?? JSON.stringify(result.error);
    const stackTrace = details?.scriptStackTraceElements
      ?.map((frame) => `  at ${frame.function} (line ${frame.lineNumber})`)
      .join("\n");
    throw new Error(`${functionName} failed: ${scriptError}${stackTrace ? `\n${stackTrace}` : ""}`);
  }

  return result.response?.result ?? null;
}
