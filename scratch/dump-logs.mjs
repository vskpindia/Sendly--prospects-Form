import { runAppsScriptFunction } from '../scripts/testing/clasp-run-helper.mjs';

async function main() {
  const scriptId = '1iPpyHz70cboeXMZh4YOGEwcp_GKKDROkH1MJ0y-XtTxk_Ud5AIOeCT9k';
  const credsPath = 'F:/Sendly/creds_json.json';

  const result = await runAppsScriptFunction({
    scriptId,
    functionName: 'testExportWorkbookState',
    params: [],
    credsPath
  });

  const logsId = result.clientContext.logsId;
  const masterId = result.scriptProperties.MASTER_REGISTRY_ID;
  const logsWb = result.workbooks[logsId];
  const registryWb = result.workbooks[masterId];
  
  if (logsWb && logsWb.sheets) {
    console.log("System Log:", JSON.stringify(logsWb.sheets['System Log'] || 'NO SYS LOG', null, 2));
    console.log("Errors:", JSON.stringify(logsWb.sheets['Errors'] || 'NO ERR LOG', null, 2));
    console.log("Job Status:", JSON.stringify(logsWb.sheets['Job Status'] || 'NO JOB T', null, 2));
  }
}

main().catch(console.error);
