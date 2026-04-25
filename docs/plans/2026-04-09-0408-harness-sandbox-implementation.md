# 0408 Harness + Sandbox Test Environment Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build a deterministic `0408` test environment so an AI agent can exhaustively test Apps Script behavior locally and verify real Google Sheets behavior in a separate sandbox workbook with exported state, diffs, and side-effect traces.

**Architecture:** Keep `tests/0408` as the primary behavior engine by extending the existing fake Apps Script runtime with scenario execution, workbook snapshots, diffs, and event tracing. Add a separate throwaway live Apps Script sandbox that stages the same `0408` source into a dedicated script project and workbook, exposes guarded test-only entrypoints, and exports machine-readable artifacts so harness output and live output can be compared scenario by scenario.

**Tech Stack:** TypeScript, Node.js, Vitest, Google Apps Script, Google Sheets, `clasp`, JSON artifact exports

---

## Assumptions

- The live sandbox will use a separate throwaway Apps Script project and workbook, not the current live environment.
- `0408` remains the runtime source of truth, and test support code may be added there only behind explicit test-mode guards.
- Live test runs must never send real emails or modify shared production Drive assets.
- Secrets and IDs stay out of git; the sandbox uses environment variables or local config files that are not committed.
- The implementation may add a coverage provider package so the repo can produce exact `0408` coverage numbers.

## Not In Scope

- Fixing production logic defects exposed by new tests
- Replacing the harness with a Sheets/Drive MCP server
- Running destructive tests against a production workbook or production script deployment
- Building a browser UI for inspecting sandbox state
- Migrating `0408` into a different runtime architecture

### Task 1: Create the shared scenario catalog and fixture format

**Files:**
- Create: `tests/0408/scenarios/types.ts`
- Create: `tests/0408/scenarios/submission-scenarios.ts`
- Create: `tests/0408/scenarios/admin-scenarios.ts`
- Create: `tests/0408/fixtures/base-client.json`
- Create: `tests/0408/fixtures/submission/valid-clean.json`
- Create: `tests/0408/fixtures/submission/throttled-repeat.json`
- Create: `tests/0408/fixtures/submission/invalid-token.json`
- Create: `tests/0408/fixtures/admin/unauthorized-menu.json`
- Create: `tests/0408/scenario-catalog.test.ts`

**Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { allScenarios } from "./scenarios/types";

describe("0408 scenario catalog", () => {
  it("defines unique scenario names with fixtures and explicit expectations", () => {
    const names = allScenarios.map((scenario) => scenario.name);

    expect(new Set(names).size).toBe(names.length);
    expect(allScenarios).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "submission.valid-clean",
          fixture: expect.any(String),
          functionName: expect.any(String),
          expected: expect.objectContaining({
            result: expect.anything()
          })
        })
      ])
    );
  });
});
```

**Step 2: Run test to verify it fails**

Run:

- `npm test -- tests/0408/scenario-catalog.test.ts`

Expected: FAIL because the scenario catalog and fixture files do not exist yet.

**Step 3: Write minimal implementation**

Create a shared scenario schema that every harness run and live sandbox run will consume. Each scenario must define:

- scenario name
- fixture path
- public Apps Script function to call
- payload
- expected result or expected error
- expected sheet diff summary
- expected event trace assertions
- expected side effects or explicit no-op assertions

Start with four canonical scenarios only:

- valid clean submission
- invalid token submission
- throttled repeat submission
- unauthorized admin/menu action

Do not add more scenario types until the execution path is working end to end.

**Step 4: Run test to verify it passes**

Run:

- `npm test -- tests/0408/scenario-catalog.test.ts`

Expected: PASS

**Step 5: Commit**

```bash
git add tests/0408/scenarios tests/0408/fixtures tests/0408/scenario-catalog.test.ts
git commit -m "test: add 0408 scenario catalog"
```

### Task 2: Add workbook snapshot, diff, and event trace helpers

**Files:**
- Create: `tests/0408/helpers/sheet-snapshot.ts`
- Create: `tests/0408/helpers/sheet-diff.ts`
- Create: `tests/0408/helpers/event-trace.ts`
- Create: `tests/0408/sheet-observability.test.ts`

**Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { diffWorkbookSnapshots } from "./helpers/sheet-diff";

describe("diffWorkbookSnapshots", () => {
  it("reports added rows and changed cells by sheet name", () => {
    const before = {
      sheets: {
        Prospects: [["Submission ID", "Status"], ["SUB-1", "Clean"]]
      }
    };
    const after = {
      sheets: {
        Prospects: [
          ["Submission ID", "Status"],
          ["SUB-1", "Clean"],
          ["SUB-2", "Throttled"]
        ]
      }
    };

    const diff = diffWorkbookSnapshots(before, after);

    expect(diff.Prospects.addedRows).toHaveLength(1);
    expect(diff.Prospects.changedCells).toEqual([]);
  });
});
```

**Step 2: Run test to verify it fails**

Run:

- `npm test -- tests/0408/sheet-observability.test.ts`

Expected: FAIL because the snapshot and diff helpers do not exist yet.

**Step 3: Write minimal implementation**

Implement three helpers:

- `sheet-snapshot.ts`: normalize workbook state into JSON with sheet names, headers, rows, and scalar values
- `sheet-diff.ts`: compare two normalized workbook states and emit row-level and cell-level changes
- `event-trace.ts`: define a normalized event contract for all writes and external side effects

Use a stable JSON shape so artifacts can be diffed by git or consumed by agents without special parsing.

**Step 4: Run test to verify it passes**

Run:

- `npm test -- tests/0408/sheet-observability.test.ts`

Expected: PASS

**Step 5: Commit**

```bash
git add tests/0408/helpers/sheet-snapshot.ts tests/0408/helpers/sheet-diff.ts tests/0408/helpers/event-trace.ts tests/0408/sheet-observability.test.ts
git commit -m "test: add 0408 observability helpers"
```

### Task 3: Instrument the local Apps Script harness for observability

**Files:**
- Modify: `tests/0408/helpers/apps-script-harness.ts`
- Modify: `tests/0408/harness-smoke.test.ts`
- Create: `tests/0408/harness-observability.test.ts`

**Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { createAppsScriptHarness } from "./helpers/apps-script-harness";

describe("apps-script harness observability", () => {
  it("captures workbook snapshots and appendRow events", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    harness.run("registerProspect", {
      referralToken: "VALIDTOKEN1",
      firstName: "Ava",
      lastName: "Stone",
      email: "ava@example.com",
      phone: "+15551234567",
      propertyAddress: "1 Main St"
    });

    const events = harness.getEvents();

    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "SpreadsheetApp",
          action: "appendRow",
          sheetName: "Prospects"
        })
      ])
    );
    expect(harness.getWorkbookSnapshot(client.dataWorkbookId)).toBeDefined();
  });
});
```

**Step 2: Run test to verify it fails**

Run:

- `npm test -- tests/0408/harness-observability.test.ts`

Expected: FAIL because the harness does not yet expose snapshots or event logs.

**Step 3: Write minimal implementation**

Extend the fake Apps Script runtime so it records:

- spreadsheet writes: `appendRow`, `setValue`, `setValues`, `insertSheet`
- Drive writes or file creation
- email sends
- URL fetch calls
- trigger creation or deletion

Expose at least these harness APIs:

- `getEvents()`
- `clearEvents()`
- `getWorkbookSnapshot(workbookId)`
- `runScenario(scenario)`

Keep deterministic UUID and clock controls intact.

**Step 4: Run test to verify it passes**

Run:

- `npm test -- tests/0408/harness-observability.test.ts`
- `npm test -- tests/0408/harness-smoke.test.ts`

Expected: PASS

**Step 5: Commit**

```bash
git add tests/0408/helpers/apps-script-harness.ts tests/0408/harness-smoke.test.ts tests/0408/harness-observability.test.ts
git commit -m "test: instrument 0408 harness for sheet observability"
```

### Task 4: Add a scenario runner for local harness execution

**Files:**
- Create: `tests/0408/helpers/run-scenario.ts`
- Create: `tests/0408/scenario-runner.test.ts`
- Create: `scripts/testing/run-harness-scenario.mjs`
- Modify: `tests/0408/prospect-flow.test.ts`
- Modify: `tests/0408/validation-security.test.ts`
- Modify: `tests/0408/setup-admin-ops.test.ts`

**Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { runHarnessScenario } from "./helpers/run-scenario";
import { findScenario } from "./scenarios/types";

describe("runHarnessScenario", () => {
  it("returns result, events, and workbook diff for a named scenario", async () => {
    const report = await runHarnessScenario(findScenario("submission.valid-clean"));

    expect(report.result).toBeDefined();
    expect(report.events.length).toBeGreaterThan(0);
    expect(report.diff.Prospects.addedRows.length).toBe(1);
  });
});
```

**Step 2: Run test to verify it fails**

Run:

- `npm test -- tests/0408/scenario-runner.test.ts`

Expected: FAIL because the scenario runner does not exist yet.

**Step 3: Write minimal implementation**

Create a shared harness scenario runner that:

- loads the fixture
- resets the harness
- captures workbook state before execution
- runs the function call or expected-throw path
- captures workbook state after execution
- emits `{ result, error, before, after, diff, events }`

Refactor the existing `0408` behavior tests to use this scenario runner where it improves reuse. Keep targeted tests that probe specific functions directly when that is clearer.

**Step 4: Run test to verify it passes**

Run:

- `npm test -- tests/0408/scenario-runner.test.ts`
- `npm test -- tests/0408/prospect-flow.test.ts`
- `npm test -- tests/0408/validation-security.test.ts`
- `npm test -- tests/0408/setup-admin-ops.test.ts`

Expected: PASS except for already-known production defect probes that are intentionally left red.

**Step 5: Commit**

```bash
git add tests/0408/helpers/run-scenario.ts tests/0408/scenario-runner.test.ts tests/0408/prospect-flow.test.ts tests/0408/validation-security.test.ts tests/0408/setup-admin-ops.test.ts scripts/testing/run-harness-scenario.mjs
git commit -m "test: add 0408 harness scenario runner"
```

### Task 5: Add artifact output and repo hygiene for scenario reports

**Files:**
- Create: `artifacts/0408/.gitkeep`
- Modify: `.gitignore`
- Create: `scripts/testing/write-scenario-artifacts.mjs`
- Create: `tests/0408/artifact-writer.test.ts`

**Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { writeScenarioArtifacts } from "../../scripts/testing/write-scenario-artifacts";

describe("writeScenarioArtifacts", () => {
  it("writes before, after, diff, and events json for a scenario report", async () => {
    const paths = await writeScenarioArtifacts({
      scenarioName: "submission.valid-clean",
      report: {
        before: { sheets: {} },
        after: { sheets: {} },
        diff: {},
        events: []
      }
    });

    expect(paths).toEqual(
      expect.objectContaining({
        before: expect.stringContaining("before.json"),
        after: expect.stringContaining("after.json"),
        diff: expect.stringContaining("diff.json"),
        events: expect.stringContaining("events.json")
      })
    );
  });
});
```

**Step 2: Run test to verify it fails**

Run:

- `npm test -- tests/0408/artifact-writer.test.ts`

Expected: FAIL because the artifact writer does not exist yet.

**Step 3: Write minimal implementation**

Create a small artifact writer that stores each scenario report under:

- `artifacts/0408/<scenario>/before.json`
- `artifacts/0408/<scenario>/after.json`
- `artifacts/0408/<scenario>/diff.json`
- `artifacts/0408/<scenario>/events.json`

Keep the directory ignored by git except for `.gitkeep`.

**Step 4: Run test to verify it passes**

Run:

- `npm test -- tests/0408/artifact-writer.test.ts`

Expected: PASS

**Step 5: Commit**

```bash
git add .gitignore artifacts/0408/.gitkeep scripts/testing/write-scenario-artifacts.mjs tests/0408/artifact-writer.test.ts
git commit -m "chore: add 0408 scenario artifact output"
```

### Task 6: Build safe live-sandbox staging and config loading

**Files:**
- Create: `scripts/testing/live-sandbox-config.mjs`
- Create: `scripts/testing/live-sandbox.config.example.json`
- Create: `scripts/testing/push-0408-sandbox.mjs`
- Create: `tests/0408/live-sandbox-config.test.ts`

**Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { readLiveSandboxConfig } from "../../scripts/testing/live-sandbox-config";

describe("readLiveSandboxConfig", () => {
  it("requires a sandbox script id and workbook id", () => {
    expect(() => readLiveSandboxConfig({})).toThrow(/sandbox/i);
  });
});
```

**Step 2: Run test to verify it fails**

Run:

- `npm test -- tests/0408/live-sandbox-config.test.ts`

Expected: FAIL because the live sandbox config module does not exist yet.

**Step 3: Write minimal implementation**

Implement a safe live-sandbox config loader that reads:

- sandbox script ID
- sandbox workbook ID
- optional sandbox Drive folder ID
- optional admin email for guard checks

Then create `push-0408-sandbox.mjs` that:

- stages `0408` source into a temporary directory outside the checked-in `0408/.clasp.json`
- writes a generated `.clasp.json` for the sandbox script ID
- pushes only to the sandbox Apps Script project

Do not mutate `0408/.clasp.json` or repoint the existing local Apps Script config.

**Step 4: Run test to verify it passes**

Run:

- `npm test -- tests/0408/live-sandbox-config.test.ts`

Expected: PASS

**Step 5: Commit**

```bash
git add scripts/testing/live-sandbox-config.mjs scripts/testing/live-sandbox.config.example.json scripts/testing/push-0408-sandbox.mjs tests/0408/live-sandbox-config.test.ts
git commit -m "chore: add 0408 live sandbox staging"
```

### Task 7: Add guarded Apps Script test support entrypoints

**Files:**
- Create: `0408/TestSupport.js`
- Modify: `tests/0408/helpers/apps-script-harness.ts`
- Create: `tests/0408/live-support.test.ts`

**Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { createAppsScriptHarness } from "./helpers/apps-script-harness";

describe("0408 TestSupport entrypoints", () => {
  it("exports sandbox reset and workbook export helpers", () => {
    const harness = createAppsScriptHarness({
      scriptFiles: ["TestSupport.js"]
    });

    expect(typeof harness.context.testResetSandbox).toBe("function");
    expect(typeof harness.context.testExportWorkbookState).toBe("function");
    expect(typeof harness.context.testRunScenario).toBe("function");
  });
});
```

**Step 2: Run test to verify it fails**

Run:

- `npm test -- tests/0408/live-support.test.ts`

Expected: FAIL because `0408/TestSupport.js` does not exist yet.

**Step 3: Write minimal implementation**

Add test-only Apps Script entrypoints guarded by a helper such as `assertTestMode_()`:

- `testResetSandbox(fixtureName)`
- `testRunScenario(name, payloadJson)`
- `testExportWorkbookState()`
- `testExportEventTrace()`

These entrypoints must only operate when a test-mode property is enabled. In non-test mode, they must throw immediately.

Keep the implementation thin by reusing existing runtime services and the new scenario catalog contract where practical.

**Step 4: Run test to verify it passes**

Run:

- `npm test -- tests/0408/live-support.test.ts`

Expected: PASS

**Step 5: Commit**

```bash
git add 0408/TestSupport.js tests/0408/helpers/apps-script-harness.ts tests/0408/live-support.test.ts
git commit -m "test: add guarded 0408 sandbox entrypoints"
```

### Task 8: Add a live scenario runner and artifact pull workflow

**Files:**
- Create: `scripts/testing/run-live-scenario.mjs`
- Create: `scripts/testing/export-live-state.mjs`
- Create: `docs/testing/0408-harness-sandbox.md`
- Modify: `package.json`

**Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { normalizeLiveScenarioResult } from "../../scripts/testing/run-live-scenario";

describe("normalizeLiveScenarioResult", () => {
  it("maps sandbox exports into the same report shape as the harness runner", () => {
    const result = normalizeLiveScenarioResult({
      before: { sheets: {} },
      after: { sheets: {} },
      diff: {},
      events: []
    });

    expect(result).toEqual(
      expect.objectContaining({
        before: expect.any(Object),
        after: expect.any(Object),
        diff: expect.any(Object),
        events: expect.any(Array)
      })
    );
  });
});
```

**Step 2: Run test to verify it fails**

Run:

- `npm test -- tests/0408/live-runner.test.ts`

Expected: FAIL because the live runner and normalization helpers do not exist yet.

**Step 3: Write minimal implementation**

Create a live runner that:

- loads a named scenario
- pushes the current `0408` source to the sandbox script project
- invokes the guarded test entrypoint
- pulls exported JSON artifacts back into `artifacts/0408/<scenario>/live/`
- normalizes the live report into the same shape as the harness runner

Document the operator workflow in `docs/testing/0408-harness-sandbox.md`, including:

- required environment variables
- how to create the throwaway workbook and script project
- how to authorize `clasp`
- how to run a single scenario locally
- how to compare harness and live outputs

Add package scripts such as:

- `test:0408:harness`
- `test:0408:scenario`
- `test:0408:live`

**Step 4: Run test to verify it passes**

Run:

- `npm test -- tests/0408/live-runner.test.ts`

Expected: PASS

**Step 5: Commit**

```bash
git add scripts/testing/run-live-scenario.mjs scripts/testing/export-live-state.mjs docs/testing/0408-harness-sandbox.md package.json tests/0408/live-runner.test.ts
git commit -m "chore: add 0408 live scenario runner"
```

### Task 9: Add exact `0408` coverage reporting and a full verification gate

**Files:**
- Modify: `package.json`
- Modify: `vitest.workspace.ts`
- Modify: `scripts/run-vitest.mjs`
- Create: `docs/testing/0408-coverage.md`

**Step 1: Write the failing test**

There is no code-level failing test for this task. The failing condition is the absence of a coverage report scoped to `0408/**/*.js`.

**Step 2: Run verification to prove the gap exists**

Run:

- `npm test -- --coverage`

Expected: FAIL or no scoped coverage output because a coverage provider is not installed/configured yet.

**Step 3: Write minimal implementation**

Add a coverage provider such as `@vitest/coverage-v8`, then configure the workspace so `0408` coverage can be generated independently and as part of the full suite. Scope the report to meaningful `0408` runtime files and explicitly exclude placeholders such as:

- `0408/Code.js`
- `0408/TemplateService.js`
- static assets that are not executable scripts

Document the commands and expected output in `docs/testing/0408-coverage.md`.

**Step 4: Run verification to prove it works**

Run:

- `npm test -- tests/0408 --coverage`

Expected: PASS with a coverage report that includes line, function, and branch coverage for `0408/**/*.js`.

**Step 5: Commit**

```bash
git add package.json vitest.workspace.ts scripts/run-vitest.mjs docs/testing/0408-coverage.md
git commit -m "chore: add 0408 coverage reporting"
```

### Task 10: Run the end-to-end proof set and record exposed defects

**Files:**
- Modify: `docs/testing/0408-harness-sandbox.md`
- Create: `artifacts/0408/verification/.gitkeep`

**Step 1: Run the proof set**

Run:

- `npm test -- tests/0408`
- `node scripts/testing/run-harness-scenario.mjs submission.valid-clean`
- `node scripts/testing/run-harness-scenario.mjs submission.invalid-token`
- `node scripts/testing/run-live-scenario.mjs submission.valid-clean`
- `node scripts/testing/run-live-scenario.mjs admin.unauthorized-menu`

Expected:

- harness suites pass except for intentionally retained production-defect probes
- harness scenario artifacts appear under `artifacts/0408/<scenario>/`
- live scenario artifacts appear under `artifacts/0408/<scenario>/live/`
- reports are comparable in shape and meaning

**Step 2: Record exposed defects without fixing them**

Update the testing doc with a short section that lists:

- scenario name
- affected `0408` file and function
- observed behavior
- whether the mismatch appears in harness only, live only, or both

Do not fix the defects in this task; only capture them.

**Step 3: Commit**

```bash
git add docs/testing/0408-harness-sandbox.md artifacts/0408/verification/.gitkeep
git commit -m "docs: record 0408 harness and sandbox verification flow"
```

## Verification Checklist

- The local harness can emit workbook snapshots, diffs, and event traces for named scenarios.
- Scenario definitions are shared between harness execution and live sandbox execution.
- The live sandbox can be reset to a known fixture without touching production resources.
- The live sandbox exports JSON artifacts that an agent can inspect without manual spreadsheet browsing.
- The repo can produce exact coverage for `0408/**/*.js`.
- Exposed defects are reported at the end rather than silently fixed.

## Notes For Execution

- Keep the live sandbox isolated. Never repoint `0408/.clasp.json`.
- Prefer a thin `TestSupport.js` layer rather than scattering test-mode branches across runtime files.
- Treat JSON artifacts as the primary debugging surface. The sheet UI is secondary.
- Preserve the current defect probes in `tests/0408/sheet-config-context.test.ts` unless the user explicitly asks to fix the production issues.
