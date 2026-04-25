/**
 * Read the actual Referrers and Prospects sheet contents via GAS Execution API.
 * This runs as the script owner who has full access to all workbooks.
 */

import { runAppsScriptFunction } from './clasp-run-helper.mjs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SANDBOX_SCRIPT_ID = '1iPpyHz70cboeXMZh4YOGEwcp_GKKDROkH1MJ0y-XtTxk_Ud5AIOeCT9k';
const CREDS_PATH = resolve(__dirname, '../../creds_json.json');

async function main() {
  // Export current workbook state via GAS
  console.log('Exporting workbook state via GAS...');
  const state = await runAppsScriptFunction({
    scriptId: SANDBOX_SCRIPT_ID,
    functionName: 'testExportWorkbookState',
    params: [],
    credsPath: CREDS_PATH,
    devMode: true,
  });

  const masterData = state?.masterData;
  if (!masterData) {
    console.log('No masterData in state:', JSON.stringify(state, null, 2).slice(0, 500));
    return;
  }

  // Referrers
  const referrers = masterData.Referrers;
  if (referrers) {
    console.log('\n═══ Referrers Sheet ═══');
    console.log('Headers:', referrers.headers?.join(' | '));
    console.log('Rows:', referrers.rows?.length ?? 0);
    (referrers.rows ?? []).forEach((row, i) => {
      console.log(`  Row ${i + 1}:`, JSON.stringify(row));
    });
  } else {
    console.log('\nReferrers sheet: [not in export]');
    console.log('Available sheets:', Object.keys(masterData).join(', '));
  }

  // Prospects (last few rows)
  const prospects = masterData.Prospects;
  if (prospects) {
    console.log('\n═══ Prospects Sheet ═══');
    console.log('Headers:', prospects.headers?.slice(0, 8).join(' | '), '...');
    console.log('Total rows:', prospects.rows?.length ?? 0);
    const rows = prospects.rows ?? [];
    const last3 = rows.slice(-3);
    last3.forEach((row, i) => {
      console.log(`  Last row ${rows.length - last3.length + i + 1}:`, JSON.stringify(row).slice(0, 200));
    });
  }
}

main().catch(e => { console.error('FATAL:', e.message); process.exit(1); });
