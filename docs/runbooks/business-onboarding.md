# Business Onboarding Runbook

## Goal

Onboard one business into the Phase 1 Sendly referral engine without exposing public intake until the internal referrer engine is proven ready.

## Prerequisites

- Google Drive parent folder shared with the operator account
- Dedicated sender identity or alias ready for verification
- DNS access for the branded referral domain
- Vercel project created
- Apps Script project created and linked with `clasp`

## Onboarding Order

1. Set `PARENT_FOLDER_ID` and other required Apps Script properties.
2. Run `masterSetup()` to create:
   - the business-data workbook with only `Referrers` and `Prospects`
   - the admin workbook with `Config`, `Email Settings`, `Public Config`, `System Log`, `Errors`, `Dashboard`, `Leaderboard`, and helper tabs
3. Run `verifyScriptProperties()` and resolve every missing key before continuing.
4. Fill `Config` and `Email Settings` with business values, sender identity, throttling policy, and runtime settings.
5. Publish the sanitized `Public Config` snapshot.
6. Import customers into `Referrers`.
7. Run referral-link generation.
8. Run QR generation.
9. Run welcome-email delivery.
10. Verify Slice 1 readiness using [testing-guide.md](/F:/Sendly/docs/runbooks/testing-guide.md) Checkpoint B.
11. Record rollback references and backup locations.
12. Only then continue to public deployment and intake activation.

## Required Evidence

- Workbook IDs and folder IDs saved in Script Properties
- `Public Config` snapshot matches approved branding
- Welcome sends are rerun-safe
- QR links are written back and shareable
- System log and error log are append-only

## Do Not Activate Intake Until

- Sender identity, SPF, DKIM, and DMARC are verified
- Domain and TLS are verified
- Backup and restore steps are documented
- Internal referrer engine has passed its gate
- Manual checklist items for infrastructure and email are complete
