/**
 * Check what SENDLY_SIGNING_SECRET is actually set in the production GAS project
 * and seed TOKEN1234 into the Referrers sheet.
 */

import { runAppsScriptFunction } from './clasp-run-helper.mjs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SANDBOX_SCRIPT_ID = '1iPpyHz70cboeXMZh4YOGEwcp_GKKDROkH1MJ0y-XtTxk_Ud5AIOeCT9k';
const CREDS_PATH = resolve(__dirname, '../../creds_json.json');

async function main() {
  // ── Read script properties (specifically SENDLY_SIGNING_SECRET) ───────────
  console.log('Reading script properties via GAS...');
  const state = await runAppsScriptFunction({
    scriptId: SANDBOX_SCRIPT_ID,
    functionName: 'testExportWorkbookState',
    params: [],
    credsPath: CREDS_PATH,
    devMode: true,
  });
  console.log('Script properties:', JSON.stringify(state?.scriptProperties, null, 2));
  
  // ── Check what token is in Referrers ──────────────────────────────────────
  const referrers = state?.workbooks?.['1DvIMEQruRSNYAsAxyb9WdccJP3St27zoRtCBLRpmwpY']?.sheets?.Referrers;
  const rows = referrers?.rows ?? referrers?.values ?? [];
  console.log('\nReferrers rows count:', rows.length);
  rows.forEach((row, i) => {
    const token = row?.['Friendly Referral Token'] ?? row?.[7];
    console.log(`  Referrers row ${i}: token="${token}", name="${row?.['First Name'] ?? ''} ${row?.['Last Name'] ?? ''}"`);
  });
  
  // ── Seed TOKEN1234 into Referrers sheet via testResetSandbox ─────────────
  // testResetSandbox with 'submission.valid-clean' fixture seeds a referrer row
  // Let's check what fixture sets TOKEN1234 specifically
  console.log('\n\nResetting sandbox with submission.valid-clean fixture to ensure TOKEN1234 is in Referrers...');
  const reset = await runAppsScriptFunction({
    scriptId: SANDBOX_SCRIPT_ID,
    functionName: 'testResetSandbox',
    params: ['submission.valid-clean'],
    credsPath: CREDS_PATH,
    devMode: true,
  });
  console.log('Reset result:', JSON.stringify(reset, null, 2).slice(0, 500));
  
  // ── Re-read state after reset ─────────────────────────────────────────────
  console.log('\nRe-reading state after reset...');
  const state2 = await runAppsScriptFunction({
    scriptId: SANDBOX_SCRIPT_ID,
    functionName: 'testExportWorkbookState',
    params: [],
    credsPath: CREDS_PATH,
    devMode: true,
  });
  
  const refs2 = state2?.workbooks?.['1DvIMEQruRSNYAsAxyb9WdccJP3St27zoRtCBLRpmwpY']?.sheets?.Referrers;
  const rows2 = refs2?.rows ?? refs2?.values ?? [];
  console.log('Referrers rows after reset:', rows2.length);
  rows2.forEach((row, i) => {
    const token = row?.['Friendly Referral Token'];
    console.log(`  Row ${i}: token="${token}", name="${row?.['First Name'] ?? ''} ${row?.['Last Name'] ?? ''}"`);
  });
  
  // Check SENDLY_SIGNING_SECRET after reset
  const props2 = state2?.scriptProperties ?? {};
  console.log('\nSENDLY_SIGNING_SECRET in script props:', props2.SENDLY_SIGNING_SECRET ?? '[not set]');
  console.log('MASTER_REGISTRY_ID:', props2.MASTER_REGISTRY_ID ?? '[not set]');
}

main().catch(e => { console.error('FATAL:', e.message); process.exit(1); });
