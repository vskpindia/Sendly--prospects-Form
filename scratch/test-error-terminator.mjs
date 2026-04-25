import { runAppsScriptFunction } from '../scripts/testing/clasp-run-helper.mjs';

async function main() {
  const scriptId = '1iPpyHz70cboeXMZh4YOGEwcp_GKKDROkH1MJ0y-XtTxk_Ud5AIOeCT9k';
  const credsPath = 'F:/Sendly/creds_json.json';

  console.log("== Resetting sandbox to fixture ==");
  await runAppsScriptFunction({
    scriptId,
    functionName: 'testSetScriptProperty',
    params: ['MOCK_GMAIL_CRASH', '1'],
    credsPath
  });

  const res = await runAppsScriptFunction({
    scriptId,
    functionName: 'testRunTrigger',
    params: ['resumeWelcomeEmailsTrigger'],
    credsPath
  });

  console.log("Result:", res);

  await runAppsScriptFunction({
    scriptId,
    functionName: 'testSetScriptProperty',
    params: ['MOCK_GMAIL_CRASH', ''],
    credsPath
  });
}
main().catch(console.error);
