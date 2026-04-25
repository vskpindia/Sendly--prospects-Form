import { runAppsScriptFunction } from '../scripts/testing/clasp-run-helper.mjs';

async function main() {
  const scriptId = '1iPpyHz70cboeXMZh4YOGEwcp_GKKDROkH1MJ0y-XtTxk_Ud5AIOeCT9k';
  const credsPath = 'F:/Sendly/creds_json.json';

  console.log("Simulating 'Refresh Dashboard' menu click on live sandbox...");
  const clickResult = await runAppsScriptFunction({
    scriptId,
    functionName: 'dispatchMenuAction',
    params: ['refreshDashboard'],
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

  console.log("Events Array:", JSON.stringify((trace?.events || []).filter(e => e.scriptName === 'refreshDashboardForClient').slice(-10), null, 2));
}

main().catch(console.error);
