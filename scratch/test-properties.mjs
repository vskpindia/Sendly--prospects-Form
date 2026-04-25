import { runAppsScriptFunction } from './scripts/testing/clasp-run-helper.mjs';

async function main() {
  const result = await runAppsScriptFunction({
    scriptId: '1iPpyHz70cboeXMZh4YOGEwcp_GKKDROkH1MJ0y-XtTxk_Ud5AIOeCT9k',
    functionName: 'testInspectProperties', // wait, does this exist? I will use a known one.
    params: [],
    credsPath: 'F:/Sendly/creds_json.json'
  });
  console.log(JSON.stringify(result, null, 2));
}

main().catch(console.error);
