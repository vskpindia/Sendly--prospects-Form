import { runAppsScriptFunction } from '../scripts/testing/clasp-run-helper.mjs';

async function main() {
  const scriptId = '1iPpyHz70cboeXMZh4YOGEwcp_GKKDROkH1MJ0y-XtTxk_Ud5AIOeCT9k';
  const credsPath = 'F:/Sendly/creds_json.json';

  console.log("Resetting sandbox to standard email fixture...");
  const resetResult = await runAppsScriptFunction({
    scriptId,
    functionName: 'testResetSandbox',
    params: ['email.bulk-welcome-with-partial-failure'],
    credsPath
  });

  console.log("Simulating 'Send Welcome Emails' menu click...");
  const clickResult = await runAppsScriptFunction({
    scriptId,
    functionName: 'dispatchMenuAction',
    params: ['sendWelcomeEmails'],
    credsPath
  });
  
  console.log("Menu click result:", clickResult);

  console.log("Fetching trace of events...");
  const trace = await runAppsScriptFunction({
    scriptId,
    functionName: 'testExportEventTrace',
    params: [],
    credsPath
  });

  console.log("Events Array:", JSON.stringify(trace?.events?.slice(-10), null, 2));
}

main().catch(console.error);
