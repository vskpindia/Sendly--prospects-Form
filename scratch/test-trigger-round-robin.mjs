import { runAppsScriptFunction } from '../scripts/testing/clasp-run-helper.mjs';

async function main() {
  const scriptId = '1iPpyHz70cboeXMZh4YOGEwcp_GKKDROkH1MJ0y-XtTxk_Ud5AIOeCT9k';
  const credsPath = 'F:/Sendly/creds_json.json';

  console.log("== Resetting Execution Timers to 0ms to Force Instant Starvation ==");
  await runAppsScriptFunction({
    scriptId,
    functionName: 'testSetScriptProperty',
    params: ['MOCK_MAX_MS', '-1'],
    credsPath
  });

  console.log("== Kicking Off Trigger 1 ==");
  await runAppsScriptFunction({
    scriptId,
    functionName: 'testRunTrigger',
    params: ['resumeWelcomeEmailsTrigger'],
    credsPath
  });

  console.log("== Removing Starvation Mock ==");
  await runAppsScriptFunction({
    scriptId,
    functionName: 'testSetScriptProperty',
    params: ['MOCK_MAX_MS', ''],
    credsPath
  });

  console.log("== Success! Check Stackdriver Logs for 'Saved resume state at index' ==");
}
main().catch(console.error);
