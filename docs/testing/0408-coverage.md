# 0408 Coverage Verification

Use this gate after installing `@vitest/coverage-v8`.

## Full-suite coverage

```bash
npm test -- --coverage
```

Expected:

- Coverage output is printed in the shell
- The report includes line, function, and branch columns
- The root suite path still runs the full workspace instead of collapsing to only `0408`
- Existing defect-probe tests can still fail until the underlying `0408` production bugs are fixed

## Scoped 0408 coverage

```bash
npm test -- tests/0408 --coverage
```

Expected:

- The coverage table only includes meaningful `0408/**/*.js` runtime files
- Placeholder and non-runtime files stay excluded:
  - `0408/Code.js`
  - `0408/TemplateService.js`
  - `0408/TestSupport.js`
  - `0408/SmsPlaceholderService.js`
  - `0408/Sidebar.html`
  - `0408/.clasp.json`
  - `0408/appsscript.json`
- The runner expands `tests/0408` and `tests/0408/**/*.test.ts` requests to explicit transpiled test files before Vitest starts
- Exact file requests such as `tests/0408/run-vitest-flow.test.ts` still stay exact
- The current `0408` defect probes in `tests/0408/sheet-config-context.test.ts` still fail until the production bug is fixed

## Current Limitation

The `0408` Apps Script runtime is executed by the harness with `vm.runInContext`, not by importing the files as Node modules.
Raw V8 coverage does not attribute executed code from that VM path back to the `0408/*.js` filenames, so the scoped report currently prints `0%` across those files even when the behavioral tests exercise them.

Today this coverage command is still useful as a scoped verification gate:

- it proves the `tests/0408` directory runs end-to-end under the coverage provider
- it keeps the coverage scope and exclusions pinned to `0408/**/*.js`
- it still surfaces the known `sheet-config-context` defect probes

It is not yet a trustworthy exact line/function/branch measure for `0408`.
Getting true code coverage for the Apps Script files will require custom instrumentation in the harness instead of relying on raw V8 coverage alone.

## Scenario coverage (2026-04-10)

Following the 2026-04-10 test-coverage-improvements work:

- Harness direct function calls: ~93 → ~123 (30 new functions covered)
- Live scenario count: 2 → 9
- Coverage gaps addressed: 7/7
- New scenarios:
  - `onboarding.full-client-setup` — `masterSetupForClient`, `provisionClientWorkspaceForClient`, `createOrVerifyWorkbook_`, `findOrCreateFolder_`
  - `referral.bulk-link-generation` — `generateReferralLinksForClient`, `generateFriendlyReferralToken`, `tokenExistsForClient`, job lifecycle
  - `email.bulk-welcome-with-partial-failure` — `sendWelcomeEmailsForClient`, `MailApp` integration, `logError`, partial-failure handling
  - `email.template-rendering` — `renderTemplate`, `getBrandSettings`, merge variable substitution
  - `submission.follow-up-scheduling` — `runScheduledFollowUps` (Phase 2 stub)

See `docs/testing/0408-harness-sandbox.md` for the full verification table.

## Convenience scripts

```bash
npm run test:coverage
npm run test:0408:coverage
```

These are equivalent to the raw `npm test -- ... --coverage` commands above and should produce the same text-only coverage output.
