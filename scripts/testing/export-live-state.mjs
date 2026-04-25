import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

function writeJsonFile(filePath, value) {
  if (typeof value === "undefined") {
    throw new Error(`Cannot write undefined JSON payload for ${filePath}`);
  }

  const serialized = JSON.stringify(value, null, 2);
  if (typeof serialized !== "string") {
    throw new Error(`Cannot serialize JSON payload for ${filePath}`);
  }

  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, `${serialized}\n`, "utf8");
  return filePath;
}

function assertValidScenarioName(scenarioName) {
  if (typeof scenarioName !== "string" || scenarioName.length === 0) {
    throw new Error("scenarioName is required");
  }

  if (!/^[A-Za-z0-9._-]+$/.test(scenarioName) || scenarioName.includes("..") || scenarioName === ".") {
    throw new Error("scenarioName must be a safe artifact path segment");
  }
}

function assertValidReport(report) {
  if (!report || typeof report !== "object") {
    throw new Error("report is required");
  }

  for (const key of ["before", "after", "diff", "events"]) {
    if (typeof report[key] === "undefined") {
      throw new Error(`report.${key} is required`);
    }
  }
}

export function writeLiveScenarioArtifacts({
  root = process.cwd(),
  scenarioName,
  report
}) {
  assertValidScenarioName(scenarioName);
  assertValidReport(report);

  const scenarioRoot = resolve(root, "artifacts", "0408", scenarioName, "live");
  const before = join(scenarioRoot, "before.json");
  const after = join(scenarioRoot, "after.json");
  const diff = join(scenarioRoot, "diff.json");
  const events = join(scenarioRoot, "events.json");
  const reportPath = join(scenarioRoot, "report.json");

  writeJsonFile(before, report.before);
  writeJsonFile(after, report.after);
  writeJsonFile(diff, report.diff);
  writeJsonFile(events, report.events);
  writeJsonFile(reportPath, report);

  return { before, after, diff, events, report: reportPath };
}

export async function main(argv = process.argv.slice(2)) {
  const args = {};

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === "--root") {
      args.root = argv[++index];
      continue;
    }

    if (arg === "--scenario-name") {
      args.scenarioName = argv[++index];
      continue;
    }

    if (arg === "--report-path") {
      args.reportPath = argv[++index];
      continue;
    }

    if (arg === "--help" || arg === "-h") {
      args.help = true;
      continue;
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  if (args.help) {
    process.stdout.write(
      [
        "Usage: node scripts/testing/export-live-state.mjs --scenario-name <name> --report-path <json> [--root path]",
        "",
        "Writes a live scenario report to artifacts/0408/<scenario>/live/."
      ].join("\n")
    );
    return;
  }

  if (!args.scenarioName) {
    throw new Error("--scenario-name is required");
  }

  if (!args.reportPath) {
    throw new Error("--report-path is required");
  }

  const report = JSON.parse(readFileSync(resolve(args.reportPath), "utf8"));
  const paths = writeLiveScenarioArtifacts({
    root: args.root,
    scenarioName: args.scenarioName,
    report
  });

  process.stdout.write(`${JSON.stringify(paths, null, 2)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
