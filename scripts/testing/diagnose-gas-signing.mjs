/**
 * Minimal script to inspect what testExportWorkbookState returns and 
 * specifically check if TOKEN1234 is in the Referrers sheet.
 * Also does a direct live doPost to the deployed GAS URL to test signing.
 */

import { runAppsScriptFunction } from './clasp-run-helper.mjs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHmac, randomUUID } from 'node:crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SANDBOX_SCRIPT_ID = '1iPpyHz70cboeXMZh4YOGEwcp_GKKDROkH1MJ0y-XtTxk_Ud5AIOeCT9k';
const CREDS_PATH = resolve(__dirname, '../../creds_json.json');

const GAS_URL = 'https://script.google.com/macros/s/AKfycbxPiPxfH_66CGVAV7jqqPrb-HZRK6nYSNm4o2_4vQi7zXnFgjVt5b7eNtzHqELZSYsZ/exec';
const SECRET = 'test-secret';

async function main() {
  // ── 1. Export workbook state and find Referrers ───────────────────────────
  console.log('Reading GAS workbook state...');
  const state = await runAppsScriptFunction({
    scriptId: SANDBOX_SCRIPT_ID,
    functionName: 'testExportWorkbookState',
    params: [],
    credsPath: CREDS_PATH,
    devMode: true,
  });

  // Print top-level keys
  console.log('Top-level keys:', Object.keys(state ?? {}));
  
  // Search for Referrers anywhere in the state
  const stateStr = JSON.stringify(state ?? {});
  console.log('TOKEN1234 present:', stateStr.includes('TOKEN1234'));
  
  // Find Referrers sheet data
  function findKeyPath(obj, targetKey, path = '') {
    if (!obj || typeof obj !== 'object') return null;
    for (const [k, v] of Object.entries(obj)) {
      const fullPath = path ? `${path}.${k}` : k;
      if (k === targetKey) return { path: fullPath, value: v };
      const found = findKeyPath(v, targetKey, fullPath);
      if (found) return found;
    }
    return null;
  }
  
  const referrersFound = findKeyPath(state, 'Referrers');
  if (referrersFound) {
    console.log('\n═══ Referrers at', referrersFound.path, '═══');
    const r = referrersFound.value;
    if (r && typeof r === 'object') {
      console.log('headers:', r.headers);
      console.log('rows count:', (r.rows ?? r.values ?? []).length);
      const rows = r.rows ?? r.values ?? [];
      rows.slice(0, 5).forEach((row, i) => console.log(`  Row ${i}:`, JSON.stringify(row).slice(0, 200)));
    }
  } else {
    console.log('\nReferrers key NOT found in export. Full export keys:');
    console.log(stateStr.slice(0, 1000));
  }

  // ── 2. Test signing by posting directly to deployed GAS ──────────────────
  console.log('\n\n═══ Direct doPost signature test ═══');
  
  const payload = {
    referralToken: 'TOKEN1234',
    name: 'Signature Test',
    email: `sig.test.${Date.now()}@example.com`,
    phone: '+15559990001',
    propertyAddress: '1 Sig Test Lane',
    mailingAddress: '1 Sig Test Lane',
    submitterRole: 'Property Owner',
    isPrimaryPropertyProtest: 'Yes',
    termsAgreedAt: new Date().toISOString(),
    idempotencyKey: `ide-${randomUUID()}`,
    sourceIpHash: '',
    requestFingerprint: '',
    selfReportedReferral: '',
    additionalProperties: [],
  };
  
  const timestamp = new Date().toISOString();
  const nonce = randomUUID();
  const payloadJson = JSON.stringify(payload);
  const signedStr = `${timestamp}.${nonce}.${payloadJson}`;
  const signature = createHmac('sha256', SECRET).update(signedStr).digest('hex');
  
  const envelope = { timestamp, nonce, keyId: 'current', signature, payload };
  
  console.log('payloadJson preview:', payloadJson.slice(0, 150));
  console.log('signedStr preview:', signedStr.slice(0, 150));
  console.log('signature:', signature);
  
  console.log('\nPOSTing to GAS...');
  try {
    const res = await fetch(GAS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(envelope),
      signal: AbortSignal.timeout(25000),
    });
    const text = await res.text();
    console.log('HTTP status:', res.status);
    try {
      const json = JSON.parse(text);
      console.log('GAS response:', JSON.stringify(json, null, 2));
    } catch {
      console.log('GAS raw response:', text.slice(0, 500));
    }
  } catch (e) {
    console.error('Fetch error:', e.message);
  }
}

main().catch(e => { console.error('FATAL:', e.message); process.exit(1); });
