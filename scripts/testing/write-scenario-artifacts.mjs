import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const REQUIRED_REPORT_KEYS = ["before", "after", "diff", "events"];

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

  if (
    !/^[A-Za-z0-9._-]+$/.test(scenarioName) ||
    scenarioName.includes("..") ||
    scenarioName === "."
  ) {
    throw new Error("scenarioName must be a safe artifact path segment");
  }
}

function assertValidReport(report) {
  if (!report || typeof report !== "object") {
    throw new Error("report is required");
  }

  for (const key of REQUIRED_REPORT_KEYS) {
    if (typeof report[key] === "undefined") {
      throw new Error(`report.${key} is required`);
    }
  }
}

export function writeScenarioArtifacts({
  root = process.cwd(),
  scenarioName,
  report
}) {
  assertValidScenarioName(scenarioName);
  assertValidReport(report);

  const scenarioRoot = resolve(root, "artifacts", "0408", scenarioName);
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
