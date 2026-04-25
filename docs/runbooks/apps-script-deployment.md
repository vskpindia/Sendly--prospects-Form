# Apps Script Deployment Runbook

## Goal

Deploy the internal Apps Script package that owns setup, locking, append-only operational workflows, queued confirmations, and scheduled jobs.

## Required Properties

- `DATA_WORKBOOK_ID`
- `ADMIN_WORKBOOK_ID`
- parent and QR folder IDs
- sender identity settings
- trigger references
- backup references

## Deployment Steps

1. Push the latest Apps Script code.
2. Run `verifyScriptProperties()` and confirm every required key is present.
3. Run `masterSetup()` only in a clean onboarding flow or test workspace.
4. Publish `Public Config`.
5. Install or verify triggers for:
   - weekly system-log backup
   - operational artifact backup
   - pending prospect confirmations
   - scheduled refresh jobs
6. Run a safe dry-run of:
   - referral-link generation
   - QR generation
   - welcome sends
7. Verify `Submission Ledger` and helper tabs exist before intake activation.

## Release Checks

- Internal writer uses `LockService` and `Submission Ledger`
- Accepted submissions queue `Confirmation Status = Pending`
- Throttled submissions do not queue confirmation delivery
- Logs remain append-only

## Rollback

- Revert the Apps Script deployment to the previous tag or pushed version
- Disable intake if the internal writer or confirmation job is not trustworthy
- Restore affected workbook state only from documented backups
