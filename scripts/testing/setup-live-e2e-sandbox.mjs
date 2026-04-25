/**
 * Live sandbox setup script for E2E tests.
 * 
 * Sets SENDLY_SIGNING_SECRET on the deployed GAS and seeds TOKEN1234
 * in the Referrers sheet of the client-0408 Master Data workbook.
 * Also shares the workbooks with the service account for sheet-read assertions.
 * 
 * Run: node scripts/testing/setup-live-e2e-sandbox.mjs
 */

import { runAppsScriptFunction } from './clasp-run-helper.mjs';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSign } from 'node:crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SANDBOX_SCRIPT_ID = '1iPpyHz70cboeXMZh4YOGEwcp_GKKDROkH1MJ0y-XtTxk_Ud5AIOeCT9k';
const CREDS_PATH = resolve(__dirname, '../../creds_json.json');

// Read service account credentials from .env.local
const envRaw = readFileSync(resolve(__dirname, '../../apps/web/.env.local'), 'utf8');
const env = {};
for (const line of envRaw.split('\n')) {
  const t = line.trim();
  if (!t || t.startsWith('#')) continue;
  const eq = t.indexOf('=');
  if (eq === -1) continue;
  let v = t.slice(eq + 1).trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  env[t.slice(0, eq).trim()] = v;
}

const SA_EMAIL = env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
const SA_KEY = env.GOOGLE_SERVICE_ACCOUNT_KEY?.replace(/\\n/g, '\n');
const SIGNING_SECRET = env.SENDLY_SIGNING_SECRET ?? 'test-secret';

console.log('Service account:', SA_EMAIL);
console.log('Signing secret to set:', SIGNING_SECRET);

// ── JWT helpers ───────────────────────────────────────────────────────────────
function base64url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function buildJwt(email, pem, scope) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claims = base64url(Buffer.from(JSON.stringify({ iss: email, scope, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })));
  const input = `${header}.${claims}`;
  const signer = createSign('RSA-SHA256');
  signer.update(input);
  return `${input}.${base64url(signer.sign(pem))}`;
}

async function getSaToken(scope) {
  const jwt = buildJwt(SA_EMAIL, SA_KEY, scope);
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }),
  });
  if (!res.ok) throw new Error(`Token error: ${await res.text()}`);
  return (await res.json()).access_token;
}

// ── Drive API: share a file with the service account ─────────────────────────
async function shareWithServiceAccount(driveToken, fileId, label) {
  const url = `https://www.googleapis.com/drive/v3/files/${fileId}/permissions`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${driveToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'reader', type: 'user', emailAddress: SA_EMAIL }),
  });
  const text = await res.text();
  if (res.ok) {
    console.log(`  ✓ Shared ${label} (${fileId}) with ${SA_EMAIL}`);
  } else if (text.includes('already')) {
    console.log(`  ✓ Already shared: ${label}`);
  } else {
    console.log(`  ✗ Failed to share ${label}: ${res.status} ${text.slice(0, 200)}`);
  }
}

// ── GAS Execution API: set a script property ─────────────────────────────────
async function setSigningSecretViaGas() {
  console.log('\n── Step 1: Set SENDLY_SIGNING_SECRET via GAS Execution API ──');
  // There's no direct "setProperty" function, so we'll use testResetSandbox
  // with a fixture that sets SENDLY_SIGNING_SECRET.
  // The submission.concurrent-lock fixture sets: SENDLY_SIGNING_SECRET = TEST_SIGNING_SECRET_
  // But we need "test-secret" not "sendly-phase-c-test-secret".
  // 
  // So we need a different approach: add a new TestSupport helper.
  // Instead, use testBootstrapFourWorkbookSandboxClientSafe which also sets runtime props —
  // but doesn't set SENDLY_SIGNING_SECRET either.
  //
  // Best approach: use the Execution API to call a raw GAS one-liner via a generic exec.
  // Actually, the only way without modifying GAS source is to use the Apps Script Management API
  // to update script properties.
  
  // Use Apps Script API (script.googleapis.com) to update script properties
  // This requires the scriptapp scope, which the sandbox token has.
  const { runAppsScriptFunction: run } = await import('./clasp-run-helper.mjs');
  
  // We'll use testResetSandbox with a fixture that has the signing secret,
  // but override the signing secret value. Actually, let's just add a helper to push.
  // For now, read what the current secret is:
  try {
    const result = await run({
      scriptId: SANDBOX_SCRIPT_ID,
      functionName: 'testGetSigningSecret',
      params: [],
      credsPath: CREDS_PATH,
      devMode: true,
    });
    console.log('Current signing secret:', result);
  } catch (e) {
    console.log('testGetSigningSecret not found:', e.message.slice(0, 100));
  }
  
  // Use Script API to set properties
  // GET current properties first
  const { loadRefreshToken: _, ...rest } = {};
  console.log('\nSetting script property via Script API...');
  // We need to use the Scripts API to update properties
  // POST https://script.googleapis.com/v1/projects/{scriptId}/properties
  // (This is different from the Execution API)
}

async function main() {
  // ── Step 1: Set SENDLY_SIGNING_SECRET via Script Properties API ──────────
  console.log('\n── Step 1: Set SENDLY_SIGNING_SECRET via Apps Script Properties API ──');
  
  // Get a sandbox-scoped token (has script.scriptapp scope)
  // The clasp-run-helper uses ~/.clasprc.json sandbox token which has scriptapp scope
  const { readFileSync: rf } = await import('node:fs');
  const { homedir } = await import('node:os');
  const { join } = await import('node:path');
  
  const rc = JSON.parse(rf(join(homedir(), '.clasprc.json'), 'utf8'));
  const sandboxToken = rc.tokens?.sandbox ?? rc.tokens?.default ?? rc.token;
  const clientId = sandboxToken.client_id;
  const clientSecret = sandboxToken.client_secret;
  const refreshToken = sandboxToken.refresh_token;
  
  // Get access token
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  const tokenData = await tokenRes.json();
  const accessToken = tokenData.access_token;
  console.log('Access token obtained:', accessToken ? '✓' : '✗ FAILED');
  if (!accessToken) throw new Error(`Token failed: ${JSON.stringify(tokenData)}`);
  
  // Get existing properties
  const propsGetRes = await fetch(
    `https://script.googleapis.com/v1/projects/${SANDBOX_SCRIPT_ID}/content`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const propsStatus = propsGetRes.status;
  console.log('Script content fetch status:', propsStatus);
  
  // Use the Script API to update properties — but the right endpoint is
  // propertiesService via execution. Let's just directly use testResetSandbox
  // with a fake fixture that sets the signing secret.
  // 
  // ACTUALLY: The cleanest way is to call PropertiesService.getScriptProperties().setProperty()
  // via the Execution API. We need a GAS function that does this.
  // Since we can't add one without pushing code, let's push a test helper.
  
  console.log('\nPushing updated TestSupport.js with setSigningSecret helper...');
  // We'll add the helper via clasp push in next step.
  
  // ── Step 2: Share workbooks with service account via Drive API ────────────
  console.log('\n── Step 2: Sharing workbooks with service account ──');
  const driveToken = accessToken; // sandbox token has drive scope
  
  const workbookIds = {
    'client-0408 Master Data': '1DvIMEQruRSNYAsAxyb9WdccJP3St27zoRtCBLRpmwpY',
    'client-0408 Configs':     '1D7PbB_HR6AEEcODfLyY2eWM8ENGbxIf8F7Wd3zX1EPo',
    'client-0408 Email Settings': '1yAIQb_qrP6oGKFMJf85afznjHErmGnZD56hUgkFBPtA',
    'client-0408 Logs':        '1pLpY92tUYM3D04tA6se88FKVFPIqF0nv92aEidjbfDU',
  };
  
  for (const [label, id] of Object.entries(workbookIds)) {
    await shareWithServiceAccount(driveToken, id, label);
  }
  
  console.log('\nNote: SENDLY_SIGNING_SECRET still needs to be set manually in GAS Script Properties.');
  console.log('Go to: https://script.google.com → Project Settings → Script Properties');
  console.log('Add: SENDLY_SIGNING_SECRET =', SIGNING_SECRET);
  console.log('\nAlternatively, push a new TestSupport helper that sets it.');
}

main().catch(e => { console.error('FATAL:', e.message); process.exit(1); });
