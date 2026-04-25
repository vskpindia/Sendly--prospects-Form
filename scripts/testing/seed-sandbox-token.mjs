/**
 * Seed the sandbox Referrers sheet and share workbooks with the service account.
 * 
 * Strategy:
 * 1. Call GAS via Execution API to check/seed TOKEN1234 in the Referrers sheet
 *    (GAS runs as script owner who has access to all workbooks)
 * 2. Try to share workbooks with service account via Drive API
 */

import { runAppsScriptFunction } from './clasp-run-helper.mjs';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const SANDBOX_SCRIPT_ID = '1iPpyHz70cboeXMZh4YOGEwcp_GKKDROkH1MJ0y-XtTxk_Ud5AIOeCT9k';
const CREDS_PATH = resolve(__dirname, '../../creds_json.json');

// workbook IDs from runbook
const MASTER_DATA_ID     = '1DvIMEQruRSNYAsAxyb9WdccJP3St27zoRtCBLRpmwpY';
const CONFIGS_ID         = '1D7PbB_HR6AEEcODfLyY2eWM8ENGbxIf8F7Wd3zX1EPo';
const EMAIL_SETTINGS_ID  = '1yAIQb_qrP6oGKFMJf85afznjHErmGnZD56hUgkFBPtA';
const LOGS_ID            = '1pLpY92tUYM3D04tA6se88FKVFPIqF0nv92aEidjbfDU';

// service account from .env.local
const envPath = resolve(__dirname, '../../apps/web/.env.local');
const envRaw = readFileSync(envPath, 'utf8');
let SA_EMAIL = '';
for (const line of envRaw.split('\n')) {
  const t = line.trim();
  if (t.startsWith('GOOGLE_SERVICE_ACCOUNT_EMAIL=')) {
    SA_EMAIL = t.slice('GOOGLE_SERVICE_ACCOUNT_EMAIL='.length).trim().replace(/^"|"$/g, '');
  }
}
console.log('Service account:', SA_EMAIL);

async function main() {
  // ── Step 1: Call GAS to read current Referrers state ─────────────────────
  console.log('\n── Step 1: Read Referrers sheet via GAS Execution API ──');
  try {
    const result = await runAppsScriptFunction({
      scriptId: SANDBOX_SCRIPT_ID,
      functionName: 'testReadReferrers',
      params: [],
      credsPath: CREDS_PATH,
      devMode: true,
    });
    console.log('Referrers result:', JSON.stringify(result, null, 2));
  } catch (e) {
    console.log('testReadReferrers not available:', e.message.slice(0, 200));
    console.log('→ Will use testBootstrapFourWorkbookSandboxClientSafe to re-seed');
  }

  // ── Step 2: Re-run the bootstrap to ensure seeding is correct ─────────────
  console.log('\n── Step 2: Re-run sandbox bootstrap to ensure TOKEN1234 is seeded ──');
  try {
    const bootstrap = await runAppsScriptFunction({
      scriptId: SANDBOX_SCRIPT_ID,
      functionName: 'testBootstrapFourWorkbookSandboxClientSafe',
      params: [],
      credsPath: CREDS_PATH,
      devMode: true,
    });
    console.log('Bootstrap result:', JSON.stringify(bootstrap, null, 2));
  } catch (e) {
    console.error('Bootstrap failed:', e.message.slice(0, 500));
  }

  // ── Step 3: Try reading Referrers again via GAS (after bootstrap) ──────────
  console.log('\n── Step 3: Run submission.valid-clean scenario to warm up ──');
  try {
    const scenario = await runAppsScriptFunction({
      scriptId: SANDBOX_SCRIPT_ID,
      functionName: 'testRunScenario',
      params: ['submission.valid-clean'],
      credsPath: CREDS_PATH,
      devMode: true,
    });
    console.log('Scenario result:', JSON.stringify(scenario, null, 2));
  } catch (e) {
    console.log('Scenario failed:', e.message.slice(0, 200));
  }
}

main().catch(e => { console.error('FATAL:', e.message); process.exit(1); });
