import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { compileScenarioRuntime } from "./run-harness-scenario.mjs";
import { push0408Sandbox } from "./push-0408-sandbox.mjs";
import { writeLiveScenarioArtifacts } from "./export-live-state.mjs";
import { runAppsScriptFunction } from "./clasp-run-helper.mjs";

function readRequiredOptionValue(argv, index, flagName) {
  const value = argv[index + 1];

  if (typeof value !== "string" || value.length === 0 || value.startsWith("-")) {
    throw new Error(`${flagName} requires a value`);
  }

  return value;
}

export function parseArgs(argv) {
  const result = {};

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === "--config") {
      result.configPath = readRequiredOptionValue(argv, index, "--config");
      index += 1;
      continue;
    }

    if (arg === "--workspace-root") {
      result.workspaceRoot = readRequiredOptionValue(argv, index, "--workspace-root");
      index += 1;
      continue;
    }

    if (arg === "--staging-root") {
      result.stagingRoot = readRequiredOptionValue(argv, index, "--staging-root");
      index += 1;
      continue;
    }

    if (arg === "--artifact-root") {
      result.artifactRoot = readRequiredOptionValue(argv, index, "--artifact-root");
      index += 1;
      continue;
    }

    if (arg === "--help" || arg === "-h") {
      result.help = true;
      continue;
    }

    if (!result.scenarioName) {
      result.scenarioName = arg;
      continue;
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  return result;
}

function serializeValue(value) {
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: value.stack ?? ""
    };
  }

  if (Array.isArray(value)) {
    return value.map((item) => serializeValue(item));
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, serializeValue(entry)])
    );
  }

  return value ?? null;
}

function reviveIsoDateStrings(value) {
  if (value instanceof Date) {
    return value;
  }

  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) {
    return new Date(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => reviveIsoDateStrings(item));
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, reviveIsoDateStrings(entry)])
    );
  }

  return value;
}

function diffWorkbookSnapshots(before, after) {
  const sheetNames = new Set([...Object.keys(before.sheets), ...Object.keys(after.sheets)]);

  return Object.fromEntries(
    [...sheetNames].map((sheetName) => {
      const beforeSheet = before.sheets[sheetName];
      const afterSheet = after.sheets[sheetName];
      const headers = afterSheet?.headers ?? beforeSheet?.headers ?? [];
      const beforeRows = beforeSheet?.rows ?? [];
      const afterRows = afterSheet?.rows ?? [];
      const sharedRowCount = Math.min(beforeRows.length, afterRows.length);
      const changedCells = [];

      for (let rowIndex = 0; rowIndex < sharedRowCount; rowIndex += 1) {
        for (const header of headers) {
          const previousValue = beforeRows[rowIndex]?.[header] ?? null;
          const nextValue = afterRows[rowIndex]?.[header] ?? null;

          if (previousValue !== nextValue) {
            changedCells.push({
              rowIndex: rowIndex + 2,
              column: header,
              before: previousValue,
              after: nextValue
            });
          }
        }
      }

      return [
        sheetName,
        {
          addedRows: afterRows.slice(beforeRows.length),
          changedCells
        }
      ];
    })
  );
}

function buildLiveDiff(beforeWorkbooks, afterWorkbooks) {
  const workbookIds = new Set([...Object.keys(beforeWorkbooks), ...Object.keys(afterWorkbooks)]);

  return Object.fromEntries(
    [...workbookIds].map((workbookId) => [
      workbookId,
      diffWorkbookSnapshots(
        beforeWorkbooks[workbookId] ?? { sheets: {} },
        afterWorkbooks[workbookId] ?? { sheets: {} }
      )
    ])
  );
}

function parseClaspOutput(stdout, functionName) {
  const text = String(stdout ?? "").trim();
  if (!text) {
    throw new Error(`${functionName} returned no output`);
  }

  try {
    return JSON.parse(text);
  } catch {
    // Fall through to the looser extraction below.
  }

  const objectStart = text.indexOf("{");
  const objectEnd = text.lastIndexOf("}");
  if (objectStart >= 0 && objectEnd > objectStart) {
    const slice = text.slice(objectStart, objectEnd + 1);
    try {
      return JSON.parse(slice);
    } catch {
      // Continue searching.
    }
  }

  const arrayStart = text.indexOf("[");
  const arrayEnd = text.lastIndexOf("]");
  if (arrayStart >= 0 && arrayEnd > arrayStart) {
    const slice = text.slice(arrayStart, arrayEnd + 1);
    try {
      return JSON.parse(slice);
    } catch {
      // Continue searching.
    }
  }

  throw new Error(`${functionName} did not return parseable JSON`);
}

export function normalizeLiveScenarioResult({
  scenario,
  fixture,
  resetReport,
  runReport
}) {
  if (!scenario) {
    throw new Error("scenario is required");
  }

  if (!fixture || typeof fixture !== "object") {
    throw new Error("fixture is required");
  }

  if (!resetReport || !runReport) {
    throw new Error("resetReport and runReport are required");
  }

  const before = resetReport.workbookState?.workbooks ?? {};
  const after = runReport.workbookState?.workbooks ?? {};
  const clientContext =
    runReport.clientContext ??
    resetReport.clientContext ??
    runReport.workbookState?.clientContext ??
    resetReport.workbookState?.clientContext ??
    null;
  const normalizedClientContext = clientContext ? reviveIsoDateStrings(clientContext) : null;

  return {
    clientContext: normalizedClientContext,
    fixture,
    result: runReport.result,
    error: runReport.error ? serializeValue(runReport.error) : null,
    before,
    after,
    diff: buildLiveDiff(before, after),
    events: runReport.eventTrace?.events ?? []
  };
}

function resolveClaspEntryPoint() {
  try {
    const where = spawnSync("where", ["clasp"], { encoding: "utf8" });
    const cmdPath = (where.stdout ?? "")
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line.endsWith("clasp.cmd"));

    if (!cmdPath) return null;

    const content = readFileSync(cmdPath, "utf8");
    const match = content.match(/node_modules[\\/]@google[\\/]clasp[\\/][^\s"]+\.js/);
    if (!match) return null;

    return join(dirname(cmdPath), match[0]);
  } catch {
    return null;
  }
}

let _cachedClaspEntry;
function getClaspEntryPoint() {
  if (_cachedClaspEntry === undefined) {
    _cachedClaspEntry = resolveClaspEntryPoint();
  }
  return _cachedClaspEntry;
}

function resolveClaspRunLaunch(platform = process.platform) {
  if (platform === "win32") {
    const entry = getClaspEntryPoint();
    if (entry) {
      return { command: process.execPath, args: [entry, "run-function"] };
    }
  }

  return { command: "npx", args: ["clasp", "run-function"] };
}

function runClaspFunction({
  runCommand = spawnSync,
  cwd,
  functionName,
  params = [],
  platform = process.platform
}) {
  const launch = resolveClaspRunLaunch(platform);
  const commandArgs = [...launch.args, functionName];

  if (params.length > 0) {
    commandArgs.push("--params", JSON.stringify(params));
  }

  const result = runCommand(launch.command, commandArgs, {
    cwd,
    encoding: "utf8",
    stdio: "pipe"
  });

  if (result.error) {
    throw result.error;
  }

  if (typeof result.status === "number" && result.status !== 0) {
    const detail = (result.stderr ?? "").trim();
    throw new Error(
      `${functionName} failed with exit code ${result.status}${detail ? `: ${detail}` : ""}`
    );
  }

  return parseClaspOutput(result.stdout, functionName);
}

export function resolveScenarioFixtureName(scenario) {
  return scenario.fixtureName ?? scenario.name;
}

export async function runLiveScenario({
  scenarioName,
  workspaceRoot = process.cwd(),
  configPath,
  stagingRoot,
  artifactRoot = workspaceRoot,
  env = process.env,
  runCommand = spawnSync,
  platform = process.platform
} = {}) {
  if (!scenarioName) {
    throw new Error("scenarioName is required");
  }

  const tempRoot = mkdtempSync(join(tmpdir(), "sendly-0408-live-"));
  compileScenarioRuntime(tempRoot, workspaceRoot);

  const scenarioModule = await import(
    pathToFileURL(join(tempRoot, "tests/0408/scenarios/shared-catalog.js")).href
  );
  const scenarios = scenarioModule.loadSharedScenarioCatalog(workspaceRoot);
  const scenario = scenarios.find((item) => item.name === scenarioName);
  if (!scenario) {
    throw new Error(`Unknown scenario: ${scenarioName}`);
  }
  const fixture = scenarioModule.loadSharedFixtureDefinition(
    resolveScenarioFixtureName(scenario),
    workspaceRoot
  );
  const pushResult = push0408Sandbox({
    workspaceRoot,
    configPath,
    stagingRoot,
    env,
    spawn: runCommand,
    platform
  });

  const fixtureName = resolveScenarioFixtureName(scenario);
  const scriptId = pushResult.config.sandboxScriptId;
  const credsPath = join(workspaceRoot, "creds_json.json");

  let resetReport;
  let runReport;

  if (runCommand === spawnSync) {
    // Real execution — use the Execution API helper (bypasses clasp scope limitations)
    resetReport = await runAppsScriptFunction({
      scriptId,
      functionName: "testResetSandbox",
      params: [fixtureName],
      credsPath
    });
    runReport = await runAppsScriptFunction({
      scriptId,
      functionName: "testRunScenario",
      params: [scenarioName],
      credsPath
    });
  } else {
    // Test execution — use the injected mock
    resetReport = runClaspFunction({
      runCommand,
      cwd: pushResult.stagingPlan.stagingSourceRoot,
      functionName: "testResetSandbox",
      params: [fixtureName],
      platform
    });
    runReport = runClaspFunction({
      runCommand,
      cwd: pushResult.stagingPlan.stagingSourceRoot,
      functionName: "testRunScenario",
      params: [scenarioName],
      platform
    });
  }

  const report = normalizeLiveScenarioResult({
    scenario,
    fixture,
    resetReport,
    runReport
  });

  writeLiveScenarioArtifacts({
    root: artifactRoot,
    scenarioName,
    report
  });

  return report;
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);

  if (options.help) {
    process.stdout.write(
      [
        "Usage: node scripts/testing/run-live-scenario.mjs <scenario-name> [--config path] [--workspace-root path] [--staging-root path] [--artifact-root path]",
        "",
        "Pushes the 0408 source bundle, runs the guarded scenario entrypoints, and writes live artifacts under artifacts/0408/<scenario>/live/."
      ].join("\n")
    );
    return;
  }

  const report = await runLiveScenario(options);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
