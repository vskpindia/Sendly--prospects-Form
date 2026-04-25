/**
 * Diagnostic script: reads the sandbox workbooks via the Sheets API
 * using the service account from apps/web/.env.local to check:
 *
 * 1. Client Registry rows in the Master Registry workbook
 * 2. Token Index entries 
 * 3. Referrers sheet of the client-0408 Master Data workbook
 * 4. Whether TOKEN1234 exists in any Referrers sheet
 *
 * Run: node scripts/testing/check-sandbox-state.mjs
 */

import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { createSign } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(__dirname, '../../apps/web/.env.local');

// ── Load env ──────────────────────────────────────────────────────────────────
function loadEnv(path) {
  if (!existsSync(path)) throw new Error(`Missing env file: ${path}`);
  const raw = readFileSync(path, 'utf8');
  const env = {};
  for (const line of raw.split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq === -1) continue;
    const k = t.slice(0, eq).trim();
    let v = t.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    env[k] = v;
  }
  return env;
}

const env = loadEnv(envPath);
const SA_EMAIL = env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
const SA_KEY_RAW = env.GOOGLE_SERVICE_ACCOUNT_KEY;

if (!SA_EMAIL || !SA_KEY_RAW) throw new Error('Missing service account credentials in .env.local');
const SA_KEY = SA_KEY_RAW.replace(/\\n/g, '\n');

// ── JWT / token ───────────────────────────────────────────────────────────────
function base64url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function buildJwt(email, pemKey, scope) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claims = base64url(Buffer.from(JSON.stringify({
    iss: email,
    scope,
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })));
  const input = `${header}.${claims}`;
  const signer = createSign('RSA-SHA256');
  signer.update(input);
  const sig = base64url(signer.sign(pemKey));
  return `${input}.${sig}`;
}

async function getToken(scope) {
  const jwt = buildJwt(SA_EMAIL, SA_KEY, scope);
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });
  if (!res.ok) throw new Error(`Token error: ${await res.text()}`);
  const data = await res.json();
  return data.access_token;
}

async function readSheet(token, spreadsheetId, range) {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(range)}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Sheets error (${res.status}): ${await res.text()}`);
  const data = await res.json();
  return data.values ?? [];
}

async function appendRow(token, spreadsheetId, sheetName, rowValues) {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(sheetName + '!A:Z')}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
  const body = { values: [rowValues] };
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Append error (${res.status}): ${await res.text()}`);
  return await res.json();
}

// ── Main ──────────────────────────────────────────────────────────────────────
const MASTER_REGISTRY_ID = '1xfQaP8j7um6U7WMGjy4yMfuPHMl_GrDTfLbAnq_0Bos';
const MASTER_DATA_ID = '1DvIMEQruRSNYAsAxyb9WdccJP3St27zoRtCBLRpmwpY';

async function main() {
  console.log('Getting service account token...');
  const roToken = await getToken('https://www.googleapis.com/auth/spreadsheets');
  console.log('Token obtained.\n');

  // 1. Client Registry
  console.log('═══ Client Registry (Master Registry workbook) ═══');
  const registry = await readSheet(roToken, MASTER_REGISTRY_ID, 'Client Registry!A:Q');
  if (registry.length === 0) {
    console.log('  [EMPTY — no headers found]');
  } else {
    console.log('  Headers:', registry[0].join(' | '));
    for (let i = 1; i < registry.length; i++) {
      console.log(`  Row ${i}:`, JSON.stringify(registry[i]));
    }
  }

  // 2. Token Index
  console.log('\n═══ Token Index (Master Registry workbook) ═══');
  let tokenIndex;
  try {
    tokenIndex = await readSheet(roToken, MASTER_REGISTRY_ID, 'Token Index!A:C');
    if (tokenIndex.length === 0) {
      console.log('  [EMPTY]');
    } else {
      for (let i = 0; i < tokenIndex.length; i++) {
        console.log(`  Row ${i}:`, JSON.stringify(tokenIndex[i]));
      }
    }
  } catch (e) {
    console.log('  [ERROR]:', e.message);
  }

  // 3. Referrers sheet of the sandbox master data workbook
  console.log('\n═══ Referrers Sheet (client-0408 Master Data workbook) ═══');
  let referrers;
  try {
    referrers = await readSheet(roToken, MASTER_DATA_ID, 'Referrers!A:Z');
    if (referrers.length === 0) {
      console.log('  [EMPTY — no rows]');
    } else {
      console.log('  Headers:', referrers[0].join(' | '));
      for (let i = 1; i < referrers.length; i++) {
        console.log(`  Row ${i}:`, JSON.stringify(referrers[i]));
      }
    }
  } catch (e) {
    console.log('  [ERROR]:', e.message);
  }

  // 4. Check for TOKEN1234
  console.log('\n═══ TOKEN1234 Search ═══');
  const allSheets = [
    { label: 'Master Registry → Referrers (if exists)', id: MASTER_REGISTRY_ID, tab: 'Referrers' },
    { label: 'client-0408 Master Data → Referrers', id: MASTER_DATA_ID, tab: 'Referrers' },
  ];
  for (const sh of allSheets) {
    let rows;
    try {
      rows = await readSheet(roToken, sh.id, `${sh.tab}!A:Z`);
    } catch {
      console.log(`  ${sh.label}: [sheet not found / error]`);
      continue;
    }
    const found = rows.slice(1).some(row => row.some(cell => String(cell).toUpperCase() === 'TOKEN1234'));
    console.log(`  ${sh.label}: TOKEN1234 ${found ? '✓ FOUND' : '✗ NOT FOUND'} (${rows.length - 1} data rows)`);
  }

  // 5. Prospects sheet — first 3 data rows
  console.log('\n═══ Prospects Sheet (client-0408 Master Data) — first 5 rows ═══');
  try {
    const prospects = await readSheet(roToken, MASTER_DATA_ID, 'Prospects!A:AG');
    console.log('  Total rows (including header):', prospects.length);
    if (prospects.length > 0) {
      console.log('  Headers:', prospects[0].slice(0, 10).join(' | '), '...');
      for (let i = 1; i < Math.min(4, prospects.length); i++) {
        console.log(`  Data row ${i}:`, JSON.stringify(prospects[i].slice(0, 8)));
      }
    }
  } catch (e) {
    console.log('  [ERROR]:', e.message);
  }
}

main().catch(e => { console.error('FATAL:', e.message); process.exit(1); });
