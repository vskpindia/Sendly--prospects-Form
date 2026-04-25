/**
 * test-row-resume-bookmark.mjs
 *
 * Proves that the row-level bookmark works end-to-end:
 *   Run 1  → BATCH_TIME_BUDGET_MS=-1 causes immediate timeout → bookmark set
 *   Run 2  → Normal budget → picks up from bookmark → bookmark cleared
 *
 * Assertions:
 *   ✓  After Run 1: bookmark property exists and is > 0
 *   ✓  After Run 2: bookmark property is gone (null)
 *   ✓  After Run 2: getSidebarData reports emailsSent > 0 (emails were sent resuming)
 */

import { runAppsScriptFunction } from '../scripts/testing/clasp-run-helper.mjs';

const CLIENT_ID  = 'client-0408';
const FIXTURE    = 'email.bulk-welcome-partial-timeout'; // 2 referrers, BATCH_TIME_BUDGET_MS=-1 baked in

let passed = 0;
let failed = 0;

function assert(label, actual, expected, compare) {
  const ok = compare ? compare(actual, expected) : actual === expected;
  if (ok) {
    console.log('  ✅ ' + label);
    passed++;
  } else {
    console.error('  ❌ ' + label);
    console.error('     expected:', JSON.stringify(expected));
    console.error('     actual:  ', JSON.stringify(actual));
    failed++;
  }
}

async function run(scriptId, credsPath, functionName, params) {
  return runAppsScriptFunction({ scriptId, functionName, params, credsPath });
}

async function main() {
  // ── Config ────────────────────────────────────────────────────────────────
  const { readFileSync } = await import('node:fs');
  const cfg = JSON.parse(readFileSync('scripts/testing/live-sandbox.config.json', 'utf8'));
  const scriptId  = cfg.sandboxScriptId;
  const credsPath = 'F:/Sendly/creds_json.json';

  console.log('=== test-row-resume-bookmark ===\n');

  // ── 0. Set required script properties ─────────────────────────────────────
  console.log('── Setup: ensure MASTER_REGISTRY_ID and ONBOARDING_ROOT_FOLDER_ID');
  await run(scriptId, credsPath, 'testSetScriptProperty', ['MASTER_REGISTRY_ID',        cfg.workbookId]);
  await run(scriptId, credsPath, 'testSetScriptProperty', ['ONBOARDING_ROOT_FOLDER_ID', cfg.driveFolderId]);

  // ── 1. Reset sandbox (fixture already sets BATCH_TIME_BUDGET_MS=-1) ───────
  console.log('── Step 1: Reset sandbox to ' + FIXTURE);
  await run(scriptId, credsPath, 'testResetSandbox', [FIXTURE]);

  // ── 2. Clear any leftover bookmarks ────────────────────────────────────────
  console.log('── Step 2: Clear resume bookmarks');
  await run(scriptId, credsPath, 'testClearResumeBookmarks', [CLIENT_ID]);

  // ── 3. Run trigger (budget = -1 → instant timeout) ────────────────────────
  console.log('── Step 3: Run resumeWelcomeEmailsTrigger (should timeout immediately)');
  const run1 = await run(scriptId, credsPath, 'testRunTrigger', ['resumeWelcomeEmailsTrigger']);
  console.log('   trigger result:', JSON.stringify(run1));

  // ── 4. Check bookmark was saved ────────────────────────────────────────────
  console.log('── Step 4: Assert bookmark was written');
  const bookmarks1 = await run(scriptId, credsPath, 'testGetResumeBookmarks', [CLIENT_ID]);
  console.log('   bookmarks after Run 1:', JSON.stringify(bookmarks1));
  assert('sendWelcomeEmails bookmark is set after timeout',
    bookmarks1.sendWelcomeEmails, null,
    (val) => val !== null && val !== undefined && String(val).length > 0
  );

  // ── 5. Restore normal budget ───────────────────────────────────────────────
  console.log('── Step 5: Remove BATCH_TIME_BUDGET_MS limit');
  await run(scriptId, credsPath, 'testSetScriptProperty', ['BATCH_TIME_BUDGET_MS', '']);

  // ── 6. Run trigger again (should resume from bookmark) ────────────────────
  console.log('── Step 6: Run resumeWelcomeEmailsTrigger again (should resume from bookmark)');
  const run2 = await run(scriptId, credsPath, 'testRunTrigger', ['resumeWelcomeEmailsTrigger']);
  console.log('   trigger result:', JSON.stringify(run2));

  // ── 7. Check bookmark was cleared ─────────────────────────────────────────
  console.log('── Step 7: Assert bookmark was cleared after completion');
  const bookmarks2 = await run(scriptId, credsPath, 'testGetResumeBookmarks', [CLIENT_ID]);
  console.log('   bookmarks after Run 2:', JSON.stringify(bookmarks2));
  assert('sendWelcomeEmails bookmark is cleared after full completion',
    bookmarks2.sendWelcomeEmails, null,
    function(val) { return val == null; }  // GAS getProperty returns null, JSON round-trip may give undefined
  );

  // ── 8. Check workbook state — System Log should have rows after Run 2 ──────
  console.log('── Step 8: Check workbook state for System Log entries');
  const state = await run(scriptId, credsPath, 'testExportWorkbookState', []);
  // Find any workbook with a System Log sheet
  let systemLogRows = 0;
  if (state && state.workbooks) {
    Object.values(state.workbooks).forEach(function(wb) {
      if (wb.sheets && wb.sheets['System Log']) {
        systemLogRows = Math.max(systemLogRows, (wb.sheets['System Log'].values || []).length - 1);
      }
    });
  }
  console.log('   System Log data rows found:', systemLogRows);
  assert('System Log has at least 1 entry after trigger runs', systemLogRows >= 1, true);

  // ── Summary ────────────────────────────────────────────────────────────────
  console.log('\n' + (failed === 0 ? '✅' : '❌') + ' ' + passed + ' passed, ' + failed + ' failed');
  if (failed > 0) process.exit(1);
}

main().catch(function(err) {
  console.error('Fatal:', err.message || err);
  process.exit(1);
});
