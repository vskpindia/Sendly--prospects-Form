# Backup And Recovery Runbook

## Goal

Keep Phase 1 recoverable after operator error, bad deployment, quota issues, or corrupted workbook state.

## What Must Be Backed Up

- business-data workbook
- admin workbook
- system log exports
- QR asset manifest and folder references
- deployment and rollback references

## Backup Cadence

- weekly automated `System Log` backup
- scheduled operational-artifact backup for both workbooks and QR references
- pre-release manual checkpoint before intake activation
- one non-production restore dry run or restore walkthrough before first public activation

## Minimum Backup Metadata

- backup timestamp
- source workbook or folder ID
- operator or trigger name
- restore target
- notes for known issues

## Restore Order

1. Freeze intake and internal mutation jobs.
2. Identify the last-known-good backup.
3. Restore the admin workbook first if configuration or helper tabs are broken.
4. Restore the business-data workbook if prospect or referrer data is corrupted.
5. Reconcile QR asset links or rebuild missing QR assets from referrer records.
6. Re-run `verifyScriptProperties()` and confirm helper tabs such as `Submission Ledger` are present.
7. Run smoke verification before reactivating intake.

## Recovery Rules

- Never overwrite current state without recording a restore note in the admin workbook.
- Prefer append-only recovery logs over silent correction.
- If duplicate prospect rows were created, review through the suspicious-referral workflow instead of deleting history blindly.
