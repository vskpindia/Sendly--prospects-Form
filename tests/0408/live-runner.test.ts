import { copyFileSync, existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { serializeHarnessScenarioReport, runHarnessScenario } from "./helpers/run-scenario";
import { findScenario } from "./scenarios/types";
import {
  normalizeLiveScenarioResult,
  parseArgs,
  resolveScenarioFixtureName,
  runLiveScenario
} from "../../scripts/testing/run-live-scenario.mjs";

describe("runLiveScenario", () => {
  it("normalizes sandbox exports into the same report shape as the harness runner", () => {
    const scenario = findScenario("submission.valid-clean");
    const harnessReport = serializeHarnessScenarioReport(runHarnessScenario(scenario));
    const resetReport = {
      clientContext: harnessReport.clientContext,
      fixtureName: scenario.name,
      scriptProperties: {},
      workbookState: {
        clientContext: harnessReport.clientContext,
        scriptProperties: {},
        workbooks: harnessReport.before
      },
      eventTrace: {
        clientContext: harnessReport.clientContext,
        scriptProperties: {},
        events: []
      }
    };
    const runReport = {
      clientContext: harnessReport.clientContext,
      fixtureName: scenario.name,
      scriptProperties: {},
      workbookState: {
        clientContext: harnessReport.clientContext,
        scriptProperties: {},
        workbooks: harnessReport.after
      },
      eventTrace: {
        clientContext: harnessReport.clientContext,
        scriptProperties: {},
        events: harnessReport.events
      },
      result: harnessReport.result,
      error: harnessReport.error
    };

    const normalized = normalizeLiveScenarioResult({
      scenario,
      fixture: harnessReport.fixture,
      resetReport,
      runReport
    });

    expect(normalized).toEqual(harnessReport);
  });

  it("prefers fixtureName over scenario name when resetting the sandbox", () => {
    expect(
      resolveScenarioFixtureName({
        name: "scenario.alias",
        fixtureName: "submission.valid-clean"
      })
    ).toBe("submission.valid-clean");

    expect(resolveScenarioFixtureName({ name: "scenario.alias" })).toBe("scenario.alias");
  });

  it("rejects missing values for required path options", () => {
    expect(() => parseArgs(["submission.valid-clean", "--config"])).toThrow(/--config/i);
    expect(() => parseArgs(["submission.valid-clean", "--workspace-root"])).toThrow(
      /--workspace-root/i
    );
    expect(() => parseArgs(["submission.valid-clean", "--staging-root"])).toThrow(
      /--staging-root/i
    );
    expect(() => parseArgs(["submission.valid-clean", "--artifact-root"])).toThrow(
      /--artifact-root/i
    );
  });

  it("pushes the sandbox, runs the guarded entrypoints, and writes live artifacts", async () => {
    const scenario = findScenario("submission.valid-clean");
    const harnessReport = serializeHarnessScenarioReport(runHarnessScenario(scenario));
    const workspaceRoot = process.cwd();
    const stagingRoot = mkdtempSync(join(tmpdir(), "sendly-live-stage-"));
    const artifactRoot = mkdtempSync(join(tmpdir(), "sendly-live-artifacts-"));
    const commands: Array<{ command: string; args: string[] }> = [];
    const runCommand = (
      command: string,
      args: string[],
      options: Record<string, unknown>
    ) => {
      commands.push({ command, args });

      if (args.includes("push")) {
        return { status: 0, stdout: "", stderr: "" };
      }

      if (args.includes("testResetSandbox")) {
        return {
          status: 0,
          stdout: JSON.stringify({
            clientContext: harnessReport.clientContext,
            fixtureName: scenario.name,
            scriptProperties: {},
            workbookState: {
              clientContext: harnessReport.clientContext,
              scriptProperties: {},
              workbooks: harnessReport.before
            },
            eventTrace: {
              clientContext: harnessReport.clientContext,
              scriptProperties: {},
              events: []
            }
          }),
          stderr: ""
        };
      }

      if (args.includes("testRunScenario")) {
        return {
          status: 0,
          stdout: JSON.stringify({
            clientContext: harnessReport.clientContext,
            fixtureName: scenario.name,
            scriptProperties: {},
            workbookState: {
              clientContext: harnessReport.clientContext,
              scriptProperties: {},
              workbooks: harnessReport.after
            },
            eventTrace: {
              clientContext: harnessReport.clientContext,
              scriptProperties: {},
              events: harnessReport.events
            },
            result: harnessReport.result,
            error: harnessReport.error
          }),
          stderr: ""
        };
      }

      throw new Error(`Unexpected command: ${command} ${args.join(" ")}`);
    };

    const report = await runLiveScenario({
      scenarioName: scenario.name,
      workspaceRoot,
      stagingRoot,
      artifactRoot,
      env: {
        LIVE_SANDBOX_SCRIPT_ID: "sandbox-script-id",
        LIVE_SANDBOX_WORKBOOK_ID: "sandbox-workbook-id"
      },
      runCommand
    });

    expect(report).toEqual(harnessReport);
    expect(commands).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          command: expect.any(String),
          args: expect.arrayContaining(["push", "--force"])
        }),
        expect.objectContaining({
          args: expect.arrayContaining(["testResetSandbox"])
        }),
        expect.objectContaining({
          args: expect.arrayContaining(["testRunScenario"])
        })
      ])
    );

    const liveRoot = join(artifactRoot, "artifacts", "0408", scenario.name, "live");
    expect(existsSync(join(liveRoot, "before.json"))).toBe(true);
    expect(existsSync(join(liveRoot, "after.json"))).toBe(true);
    expect(existsSync(join(liveRoot, "diff.json"))).toBe(true);
    expect(existsSync(join(liveRoot, "events.json"))).toBe(true);
    expect(JSON.parse(readFileSync(join(liveRoot, "before.json"), "utf8"))).toEqual(
      harnessReport.before
    );
  });

  it("uses the shared fixture catalog for the live report fixture when JSON drifts", async () => {
    const tempWorkspace = mkdtempSync(join(tmpdir(), "sendly-live-fixture-parity-"));
    copyWorkspaceSubset("tests/0408/helpers", join(tempWorkspace, "tests/0408/helpers"));
    copyWorkspaceSubset("tests/0408/scenarios", join(tempWorkspace, "tests/0408/scenarios"));
    mkdirSync(join(tempWorkspace, "0408"), { recursive: true });
    writeFileSync(
      join(tempWorkspace, "0408/appsscript.json"),
      readFileSync("0408/appsscript.json", "utf8"),
      "utf8"
    );
    mkdirSync(join(tempWorkspace, "tests/0408/fixtures/submission"), { recursive: true });
    copyFileSync(
      "0408/TestSupport.js",
      join(tempWorkspace, "0408/TestSupport.js")
    );
    writeFileSync(
      join(tempWorkspace, "tests/0408/fixtures/submission/valid-clean.json"),
      JSON.stringify({ drifted: true }, null, 2),
      "utf8"
    );

    const harnessReport = serializeHarnessScenarioReport(
      runHarnessScenario(findScenario("submission.valid-clean"))
    );
    const runCommand = (command: string, args: string[]) => {
      if (args.includes("push")) {
        return { status: 0, stdout: "", stderr: "" };
      }

      if (args.includes("testResetSandbox")) {
        return {
          status: 0,
          stdout: JSON.stringify({
            clientContext: harnessReport.clientContext,
            fixtureName: "submission.valid-clean",
            scriptProperties: {},
            workbookState: {
              clientContext: harnessReport.clientContext,
              scriptProperties: {},
              workbooks: harnessReport.before
            },
            eventTrace: {
              clientContext: harnessReport.clientContext,
              scriptProperties: {},
              events: []
            }
          }),
          stderr: ""
        };
      }

      if (args.includes("testRunScenario")) {
        return {
          status: 0,
          stdout: JSON.stringify({
            clientContext: harnessReport.clientContext,
            fixtureName: "submission.valid-clean",
            scriptProperties: {},
            workbookState: {
              clientContext: harnessReport.clientContext,
              scriptProperties: {},
              workbooks: harnessReport.after
            },
            eventTrace: {
              clientContext: harnessReport.clientContext,
              scriptProperties: {},
              events: harnessReport.events
            },
            result: harnessReport.result,
            error: harnessReport.error
          }),
          stderr: ""
        };
      }

      throw new Error(`Unexpected command: ${command} ${args.join(" ")}`);
    };

    const report = await runLiveScenario({
      scenarioName: "submission.valid-clean",
      workspaceRoot: tempWorkspace,
      stagingRoot: mkdtempSync(join(tmpdir(), "sendly-live-fixture-stage-")),
      artifactRoot: mkdtempSync(join(tmpdir(), "sendly-live-fixture-artifacts-")),
      env: {
        LIVE_SANDBOX_SCRIPT_ID: "sandbox-script-id",
        LIVE_SANDBOX_WORKBOOK_ID: "sandbox-workbook-id"
      },
      runCommand
    });

    expect(report.fixture).toEqual(harnessReport.fixture);
  });

  it("normalizes shared doPost scenarios through the same live runner path", () => {
    const scenario = findScenario("submission.multi-property-valid");
    const harnessReport = serializeHarnessScenarioReport(runHarnessScenario(scenario));
    const normalized = normalizeLiveScenarioResult({
      scenario,
      fixture: harnessReport.fixture,
      resetReport: {
        clientContext: harnessReport.clientContext,
        fixtureName: scenario.fixtureName ?? scenario.name,
        scriptProperties: {},
        workbookState: {
          clientContext: harnessReport.clientContext,
          scriptProperties: {},
          workbooks: harnessReport.before
        },
        eventTrace: {
          clientContext: harnessReport.clientContext,
          scriptProperties: {},
          events: []
        }
      },
      runReport: {
        clientContext: harnessReport.clientContext,
        fixtureName: scenario.fixtureName ?? scenario.name,
        scriptProperties: {},
        workbookState: {
          clientContext: harnessReport.clientContext,
          scriptProperties: {},
          workbooks: harnessReport.after
        },
        eventTrace: {
          clientContext: harnessReport.clientContext,
          scriptProperties: {},
          events: harnessReport.events
        },
        result: harnessReport.result,
        error: harnessReport.error
      }
    });

    expect(normalized).toEqual(harnessReport);
  });
});

function copyWorkspaceSubset(sourceRoot: string, targetRoot: string) {
  const entries = readdirSync(sourceRoot, { withFileTypes: true });
  mkdirSync(targetRoot, { recursive: true });

  for (const entry of entries) {
    const sourcePath = join(sourceRoot, entry.name);
    const targetPath = join(targetRoot, entry.name);

    if (entry.isDirectory()) {
      copyWorkspaceSubset(sourcePath, targetPath);
      continue;
    }

    if (!entry.isFile()) {
      continue;
    }

    if (!/\.tsx?$/.test(entry.name) || /\.test\.tsx?$/.test(entry.name)) {
      continue;
    }

    copyFileSync(sourcePath, targetPath);
  }
}
