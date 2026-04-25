# Manual Testing Checklist

This checklist is intentionally short. Automated tests should cover normal regressions. Manual testing is reserved for launch-critical checks that depend on live infrastructure, real mailboxes, or visual review.

## Infrastructure Checks

- [ ] Verify `masterSetup()` created exactly one business-data workbook containing only `Referrers` and `Prospects`.
- [ ] Verify config, email settings, public config, logs, errors, dashboards, and helper tabs live only in the separate admin workbook.
- [ ] Verify the branded domain resolves to the expected deployment.
- [ ] Verify TLS is active and the certificate matches the branded domain.
- [ ] Verify the health endpoint returns `200` from the live deployment.
- [ ] Verify operator accounts can access the admin workbook, data workbook, and sender mailbox.
- [ ] Verify Script Properties include the expected workbook IDs, folder IDs, sender identity, and trigger references.
- [ ] Verify the weekly log-backup trigger is installed or intentionally documented as pending.
- [ ] Verify the public-config snapshot is current and matches the intended live branding.
- [ ] Verify backup and restore references exist for the business-data workbook, admin workbook, and QR assets.
- [ ] Perform one non-production restore dry run or restore walkthrough before launch and record the result.
- [ ] Verify rollback instructions and last-known-good deployment references are available before launch.

## Email and Identity Checks

- [ ] Verify the sender identity is configured correctly for the business mailbox.
- [ ] Verify SPF, DKIM, and DMARC records are valid where applicable.
- [ ] Send a welcome email and verify branding, links, QR rendering, and `reply-to` behavior.
- [ ] Verify a reply lands in the expected mailbox and can be handled by the operator.

## Public Journey Checks

- [ ] Open a live referral link and verify the branded referral page loads correctly.
- [ ] Verify the referral token is prefilled or resolved correctly on the form.
- [ ] Verify the form includes first name, last name, email, phone, property address, and comments, and that branding matches the published public-config snapshot.
- [ ] Submit a valid referral and verify the response succeeds without waiting on downstream jobs.
- [ ] Verify exactly one prospect row and one log row are created for the successful submission.
- [ ] Verify the successful row is created with `Confirmation Status = Pending`, then run the confirmation job and verify it moves to sent state.
- [ ] Confirm automated suites, not the launch checklist, cover invalid token rejection, duplicate handling, throttling, private-writer signature rejection, confirmation suppression, queued delivery, click tracking, and text sanitization unless a live incident requires manual diagnosis.

## Operations Checks

- [ ] Verify a manual attribution action updates the intended prospect and appends an audit log entry.
- [ ] Verify a pipeline status change is reflected correctly in the admin workbook.
- [ ] Verify suspicious-referral controls flag repeated patterns for manual review without deleting historical rows.
- [ ] Verify dashboard counts and leaderboard values refresh after the scheduled or manual refresh path runs.
- [ ] Verify the latest system log and error log are append-only and contain only understood non-blocking entries before launch.
