# 0408 High-Risk + Live Scenario Expansion Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Expand `0408` test coverage with higher-risk failure/idempotency checks and add new shared scenarios that can run through both the local harness and the live GAS sandbox.

**Architecture:** Reuse the existing shared scenario catalog in `0408/TestSupport.js` as the source of truth. Add generic scenario fixture controls for runtime-property overrides, sheet removals, and repeated invocation so both the harness runner and live runner can exercise the same risk cases without adding production-only code paths.

**Tech Stack:** TypeScript, Vitest, Node.js, Google Apps Script, shared fixture JSON, live sandbox runner

---

### Task 1: Add failing tests for new live scenarios and high-risk behaviors

**Files:**
- Modify: `tests/0408/scenario-catalog.test.ts`
- Create: `tests/0408/high-risk-live-scenarios.test.ts`

**Step 1: Write the failing tests**

- Assert the shared catalog includes new scenarios:
  - `onboarding.rerun-existing-workspace`
  - `referral.rerun-single-link-generation`
  - `trigger.follow-up-wrapper`
  - `admin.no-active-client-menu`
- Assert the new rerun scenarios execute through `runHarnessScenario`.
- Assert high-risk direct behaviors:
  - onboarding rerun does not duplicate QR folders
  - welcome-email rerun does not resend successful rows
  - QR generation logs failures but continues
  - missing required sheets fail loudly
  - admin/setup auth guards reject unauthorized entry

**Step 2: Run the tests to verify they fail**

Run:

- `npm test -- tests/0408/scenario-catalog.test.ts tests/0408/high-risk-live-scenarios.test.ts`

Expected: FAIL because the scenarios, fixture controls, and some harness helpers do not exist yet.

### Task 2: Add minimal shared-scenario support

**Files:**
- Modify: `tests/0408/scenarios/types.ts`
- Modify: `tests/0408/scenarios/shared-catalog.ts`
- Modify: `tests/0408/helpers/apps-script-harness.ts`
- Modify: `0408/TestSupport.js`
- Create: new fixture JSON files under `tests/0408/fixtures/`

**Step 1: Implement the smallest feature set to satisfy the tests**

- Add optional `repeatCount` on scenarios.
- Add optional fixture controls:
  - `scriptProperties`
  - `removeSheets`
- Teach both the harness and `TestSupport.js` reset path to apply those controls.
- Add only the helper methods needed by the tests, including fake workbook sheet deletion.

### Task 3: Verify focused tests and the broader 0408 suite

**Files:**
- Modify: `docs/testing/0408-harness-sandbox.md`

**Step 1: Run focused tests**

Run:

- `npm test -- tests/0408/scenario-catalog.test.ts tests/0408/high-risk-live-scenarios.test.ts`

**Step 2: Run the full 0408 suite**

Run:

- `npm test -- tests/0408`

Expected: PASS except for the two existing defect probes in `tests/0408/sheet-config-context.test.ts`.

**Step 3: Update the sandbox doc**

- Document the new live scenarios and what they are intended to verify.
