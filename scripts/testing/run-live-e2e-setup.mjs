/**
 * Call testSetupLiveE2eSandbox to configure the deployed GAS for E2E tests.
 */
import { runAppsScriptFunction } from './clasp-run-helper.mjs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SANDBOX_SCRIPT_ID = '1iPpyHz70cboeXMZh4YOGEwcp_GKKDROkH1MJ0y-XtTxk_Ud5AIOeCT9k';
const CREDS_PATH = resolve(__dirname, '../../creds_json.json');

async function main() {
  console.log('Setting up live E2E sandbox...');
  const result = await runAppsScriptFunction({
    scriptId: SANDBOX_SCRIPT_ID,
    functionName: 'testSetupLiveE2eSandbox',
    params: ['test-secret'],  // must match apps/web/.env.local SENDLY_SIGNING_SECRET
    credsPath: CREDS_PATH,
    devMode: true,
  });
  console.log('Result:', JSON.stringify(result, null, 2));
  
  // Verify
  const secret = await runAppsScriptFunction({
    scriptId: SANDBOX_SCRIPT_ID,
    functionName: 'testGetSigningSecret',
    params: [],
    credsPath: CREDS_PATH,
    devMode: true,
  });
  console.log('\nVerification - SENDLY_SIGNING_SECRET:', secret);
  
  if (secret === 'test-secret') {
    console.log('\n✓ Signing secret correctly set to "test-secret"');
    console.log('✓ TOKEN1234 seeded:', result?.tokenSeeded);
    console.log('✓ Token index rebuilt:', result?.tokenIndexRebuild);
    console.log('\nSandbox is ready. Run the tests with:');
    console.log('  $env:LIVE_E2E="true"; pnpm exec playwright test tests/e2e/live-envelope.spec.ts tests/e2e/live-integration.spec.ts --reporter=line');
  } else {
    console.error('✗ Signing secret NOT set correctly. Got:', secret);
  }
}

main().catch(e => { console.error('FATAL:', e.message); process.exit(1); });
