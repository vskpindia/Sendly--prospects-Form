# Vercel Deployment Runbook

## Goal

Deploy the branded public `Next.js` surface without exposing internal workbook IDs, Apps Script URLs, or raw admin-sheet data.

## Required Environment Variables

- web runtime secrets for the private internal writer
- admin workbook ID or sanitized public-config access settings
- domain or base URL values required by the web app
- health-check and smoke-test configuration

## Deployment Steps

1. Confirm the latest `Public Config` snapshot is published from the admin workbook.
2. Set or verify all Vercel environment variables.
3. Deploy the preview build.
4. Run local or preview verification for:
   - `/api/health`
   - tokenized referral page render
   - public config loading
   - no workbook IDs or secrets in responses
5. Attach the branded domain.
6. Verify TLS issuance and routing.
7. Run smoke checks against the preview or production URL.
8. Keep intake inactive until the internal writer, sender identity, and operator checks are complete.

## Rollback

- Keep the previous successful deployment URL and build reference in `Config`.
- If smoke checks fail, restore the last-known-good deployment and leave intake inactive.
- Re-run only after the failure is logged and understood.
