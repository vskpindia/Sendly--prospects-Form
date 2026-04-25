import { runAppsScriptFunction } from '../scripts/testing/clasp-run-helper.mjs';

async function main() {
  const scriptId = '1iPpyHz70cboeXMZh4YOGEwcp_GKKDROkH1MJ0y-XtTxk_Ud5AIOeCT9k';
  const credsPath = 'F:/Sendly/creds_json.json';

  console.log("== Setup: Enforcing Master Registry ID ==");
  await runAppsScriptFunction({
    scriptId,
    functionName: 'testSetScriptProperty',
    params: ['MASTER_REGISTRY_ID', '1xfQaP8j7um6U7WMGjy4yMfuPHMl_GrDTfLbAnq_0Bos'],
    credsPath
  });
  await runAppsScriptFunction({
    scriptId,
    functionName: 'testSetScriptProperty',
    params: ['ONBOARDING_ROOT_FOLDER_ID', '1So3JvGCcJaA8sEVjoMxWZlL5odOBqSjq'],
    credsPath
  });

  console.log("== Day 1: Resetting sandbox to quota exhausted fixture ==");
  const resetResult = await runAppsScriptFunction({
    scriptId,
    functionName: 'testResetSandbox',
    params: ['email.bulk-welcome-quota-exhausted'],
    credsPath
  });

  console.log("== Day 1: Triggering Welcome Emails (Quota = 2) ==");
  const firstBatchResult = await runAppsScriptFunction({
    scriptId,
    functionName: 'testRunTrigger',
    params: ['resumeWelcomeEmailsTrigger'],
    credsPath
  });
  console.log("Day 1 Result:", firstBatchResult);

  console.log("== Day 2: Simulating Next Day (Quota = 100) ==");
  await runAppsScriptFunction({
    scriptId,
    functionName: 'testSetScriptProperty',
    params: ['MOCK_GMAIL_QUOTA', '100'],
    credsPath
  });

  console.log("== Day 2: Triggering Welcome Emails Again ==");
  const secondBatchResult = await runAppsScriptFunction({
    scriptId,
    functionName: 'testRunTrigger',
    params: ['resumeWelcomeEmailsTrigger'],
    credsPath
  });
  console.log("Day 2 Result:", secondBatchResult);

  console.log("== Fetching Event Trace Object to Verify No Duplicates ==");
  const trace = await runAppsScriptFunction({
    scriptId,
    functionName: 'testExportEventTrace',
    params: [],
    credsPath
  });

  console.log("Recent Events:");
  const events = trace?.events || [];
  events.slice(-15).forEach(e => {
    console.log(`[${e.scriptName}] ${e.status}: ${e.notes}`);
  });
}

main().catch(console.error);
