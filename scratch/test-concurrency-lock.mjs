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

  console.log("== Resetting sandbox to fixture ==");
  await runAppsScriptFunction({
    scriptId,
    functionName: 'testResetSandbox',
    params: ['email.bulk-welcome-quota-exhausted'],
    credsPath
  });

  console.log("== Launching UI Dispatch and Trigger Dispatch Simultaneously ==");
  const p1 = runAppsScriptFunction({
    scriptId,
    functionName: 'testRunTrigger',
    params: ['resumeWelcomeEmailsTrigger'],
    credsPath
  });
  
  // Stagger slightly so node has enough time to issue HTTP
  await new Promise(resolve => setTimeout(resolve, 100));

  const p2 = runAppsScriptFunction({
    scriptId,
    functionName: 'testRunTrigger',
    params: ['resumeWelcomeEmailsTrigger'],
    credsPath
  });

  try {
    const results = await Promise.all([p1, p2]);
    console.log("\\nRun 1 Result:");
    console.dir(results[0]);
    console.log("\\nRun 2 Result (should be bounced/error or empty):");
    console.dir(results[1]);
  } catch(e) {
    console.error("Concurrent Test Execution Error:", e);
  }
}
main().catch(console.error);
