# 0408 Harness + Sandbox

This workflow keeps the local harness and the live Apps Script sandbox aligned.

## Environment

Set one of the following config sources before running the live flow:

- `scripts/testing/live-sandbox.config.json`
- `LIVE_SANDBOX_SCRIPT_ID`
- `LIVE_SANDBOX_WORKBOOK_ID`
- `LIVE_SANDBOX_DRIVE_FOLDER_ID`
- `LIVE_SANDBOX_ADMIN_EMAIL`

The live runner also expects the sandbox project to have `SENDLY_TEST_MODE` enabled in its script properties.

The live runner uses the Apps Script Execution API directly (`scripts/testing/clasp-run-helper.mjs`) instead of `clasp run`, because `clasp run` does not request the `spreadsheets` or `drive` OAuth scopes needed by the 0408 runtime. Run `node scripts/testing/sandbox-auth.mjs` once to authorize with the correct scopes; the token is saved to `~/.clasprc.json` under `tokens.sandbox`.

## Sandbox setup

### Recommended topology

Use a true 4-workbook sandbox when validating onboarding, workbook routing,
sharing permissions, and any scenario where workbook boundaries matter.

- One **registry workbook** for `MASTER_REGISTRY_ID`
- One **Drive onboarding root folder** where client workspaces are created
- Inside each client workspace, onboarding creates 4 workbooks:
  - `Sendly - Master Data`
  - `Sendly - Configs`
  - `Sendly - Email Settings`
  - `Sendly - Logs`

The older single-workbook sandbox remains useful for quick intake checks, but
it is not enough to prove real workbook-boundary behavior.

1. Create a fresh Google Sheets workbook for the throwaway sandbox data.
2. Create or attach a companion Apps Script project for that workbook, then copy the workbook ID and Apps Script project ID into the config.
3. Authenticate `clasp` for `run-function` with Google API credentials, for example with `npx clasp login --creds path/to/credentials.json`. The normal interactive `clasp login` flow alone is not enough for `run-function`; follow the current `clasp run` setup guidance for your credential file and project.
4. Run `node scripts/testing/sandbox-auth.mjs` to authorize with the required OAuth scopes (spreadsheets, drive, etc.). This saves a sandbox-specific token to `~/.clasprc.json`.
5. Copy `scripts/testing/live-sandbox.config.example.json` to `scripts/testing/live-sandbox.config.json`.
6. Fill in:
   - `sandboxScriptId` = the Apps Script project id for the sandbox runtime
   - `workbookId` = the registry workbook id
   - `driveFolderId` = the onboarding root folder id
   - `adminEmail` = the sandbox operator email
7. Add these script properties in the Apps Script project settings:
   - `SENDLY_TEST_MODE` = `true`
   - `MASTER_REGISTRY_ID` = the registry workbook id
   - `ENVIRONMENT` = `sandbox`
   - `CLIENT_ID` = any identifier (e.g. `client-sandbox`)
   - `CLIENT_NAME` = any name (e.g. `Sandbox Client`)
   - `PRIMARY_FOLDER_ID` = an existing client workspace folder id under the onboarding root
   - `MASTER_DATA_ID` = the seeded client's Master Data workbook id
   - `CONFIGS_ID` = the seeded client's Configs workbook id
   - `EMAIL_SETTINGS_ID` = the seeded client's Email Settings workbook id
   - `LOGS_ID` = the seeded client's Logs workbook id
   - `ONBOARDING_ROOT_FOLDER_ID` = the onboarding root folder id
8. Create these sheets in the **registry workbook**: `Client Registry`, `Token Index`, `Audit Log`.
9. Create one seeded client workspace under the onboarding root with 4 workbooks matching the script properties above:
   - Master Data: `Referrers`, `Prospects`
   - Configs: `Config`, `Lookup Lists`, `Dashboard`
   - Email Settings: `Templates`, `Merge Variables`, `Brand Settings`
   - Logs: `System Log`, `Errors`, `Trigger Audit`, `Job Status`
10. Add one row in the registry workbook `Client Registry` sheet for the seeded client, with the 4 workbook ids populated in the role columns.
11. Make sure the sandbox project has `TestSupport.js` and the current `0408` source pushed to it.
12. Create one API-executable deployment for the sandbox project if it does not already exist. The live runner stages a temporary `0408/appsscript.json` with `executionApi.access = "ANYONE"` before it pushes.

### Lightweight fallback

If you only need a quick submission smoke test, you can still point
`MASTER_DATA_ID`, `CONFIGS_ID`, `EMAIL_SETTINGS_ID`, and `LOGS_ID` at the same
throwaway workbook. Do not rely on that mode for final onboarding or workbook
boundary verification.

## Running one scenario

Use the package scripts with a scenario name:

```bash
pnpm test:0408:scenario -- submission.valid-clean
pnpm test:0408:live -- submission.valid-clean
```

`test:0408:scenario` runs the harness-only path locally and writes artifacts under `artifacts/0408/<scenario>/`. `test:0408:live` stages the source, runs the guarded sandbox entrypoints, and writes live artifacts under `artifacts/0408/<scenario>/live/`.

The staging step rewrites only the temporary sandbox copy of `0408/appsscript.json`; it does not mutate the checked-in source manifest. That keeps the repo clean while still satisfying the `clasp run-function` prerequisite documented by clasp.

## Additional shared scenarios

The shared catalog now includes extra scenarios intended to cover higher-risk behavior in both the local harness and the live sandbox:

- `admin.no-active-client-menu` - dispatch guard when `CLIENT_ID` is blank
- `onboarding.rerun-existing-workspace` - repeated setup against the same workspace
- `referral.rerun-single-link-generation` - repeated referral-link generation against an already-generated row
- `referral.missing-referrers-sheet` - malformed workbook state with the `Referrers` sheet removed
- `trigger.follow-up-wrapper` - trigger-wrapper execution through `runScheduledFollowUpsTrigger`

These scenarios use the same shared fixture catalog as the existing suite. Fixture controls can now override script properties, remove seeded sheets, and repeat a scenario invocation multiple times before exporting the final artifact set.

## Comparing harness and live output

1. Run the harness scenario first and keep the generated artifacts.
2. Run the live scenario with the same scenario name.
3. Compare `artifacts/0408/<scenario>/report.json` with `artifacts/0408/<scenario>/live/report.json`.
4. If the reports differ, compare `before.json`, `after.json`, `diff.json`, and `events.json` in the same folders.

The live report is normalized into the same shape as the harness report, so a straight JSON diff should be readable. If the shapes diverge, check the sandbox push step first and then compare the exported workbook snapshots.

## Verification results

Harness proof set run on 2026-04-10.

| Suite / scenario | Result |
|---|---|
| `tests/0408` (full suite, 19 files) | PASS (except 2 intentional defect probes) |
| `submission.valid-clean` (harness) | PASS — artifacts written |
| `submission.invalid-token` (harness) | PASS — artifacts written |
| `submission.throttled-repeat` (harness) | PASS — artifacts written |
| `admin.unauthorized-menu` (harness) | PASS — artifacts written |
| `onboarding.full-client-setup` (harness) | PASS — artifacts written |
| `referral.bulk-link-generation` (harness) | PASS — attempts all 3 rows; 2 fail with token collisions due to harness's deterministic `Utilities.getUuid()` (live uses real random UUIDs) |
| `email.bulk-welcome-with-partial-failure` (harness) | PASS — artifacts written |
| `email.template-rendering` (harness) | PASS — artifacts written |
| `submission.follow-up-scheduling` (harness) | PASS — artifacts written |
| `submission.valid-clean` (live) | PASS — artifacts written under `live/` |
| `admin.unauthorized-menu` (live) | PASS — artifacts written under `live/` |
| `submission.invalid-token` (live) | PASS — artifacts written under `live/` |
| `submission.throttled-repeat` (live) | PASS — artifacts written under `live/` |
| `onboarding.full-client-setup` (live) | PASS — creates real Drive folders/workbooks in sandbox |
| `referral.bulk-link-generation` (live) | PASS — processed 3, skipped 0 (real random UUIDs avoid collisions) |
| `email.bulk-welcome-with-partial-failure` (live) | PASS — 2 welcome emails sent, 1 invalid-email error logged (requires `script.send_mail` scope) |
| `email.template-rendering` (live) | PASS — artifacts written under `live/` |
| `submission.follow-up-scheduling` (live) | PASS — stub function logs "Phase 2 feature" |

## Exposed defects

These defects were found by the harness test suite. They are intentionally left unfixed and tracked as failing test probes in `tests/0408/sheet-config-context.test.ts`.

### 1. Workspace-name sanitization leaves extra whitespace

- **Scenario:** harness-only (no live comparison yet)
- **File:** `0408/Setup.js`, function `sanitizeWorkspaceName_`
- **Observed:** `sanitizeWorkspaceName_("A/B   Realty <>")` returns `"A B   Realty"` (consecutive spaces preserved)
- **Expected:** `"A B Realty"` (consecutive spaces collapsed to one)
- **Impact:** Workspace names with slashes or special characters may end up with extra whitespace, causing cosmetic issues or downstream lookup mismatches.

### 2. Summary metrics report 0 active links for active referrers

- **Scenario:** harness-only (no live comparison yet)
- **File:** `0408/LogService.js`, function `calculateSummaryMetrics`
- **Observed:** A referrer row with status `"Active"` produces `activeLinks: 0`
- **Expected:** `activeLinks: 1`
- **Impact:** Admin dashboard summary underreports the number of active referral links, which could mislead operators about referral program reach.
