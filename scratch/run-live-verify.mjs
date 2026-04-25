import { runAppsScriptFunction } from '../scripts/testing/clasp-run-helper.mjs';

async function main() {
  const scriptId = '1iPpyHz70cboeXMZh4YOGEwcp_GKKDROkH1MJ0y-XtTxk_Ud5AIOeCT9k';
  const credsPath = 'F:/Sendly/creds_json.json';

  console.log("1. Injecting test data into sandbox (TST-99 with 2 prospects, 1 Won, 1 Lost)...");
  const injectResult = await runAppsScriptFunction({
    scriptId,
    functionName: 'injectTestSandboxData',
    params: [],
    credsPath
  });
  console.log("Inject Result:", injectResult);

  console.log("\n2. Executing fast force-refresh dashboard...");
  await runAppsScriptFunction({
    scriptId,
    functionName: 'testForceRefreshDashboard',
    params: [],
    credsPath
  });
  console.log("Dashboard refreshed.");

  console.log("\n3. Verifying the physical spreadsheet data for TST-99...");
  const verifyResult = await runAppsScriptFunction({
    scriptId,
    functionName: 'verifyTestSandboxData',
    params: [],
    credsPath
  });
  console.log("\nFinal Values on the Live Sheet:");
  console.log(verifyResult);
}

main().catch(console.error);
