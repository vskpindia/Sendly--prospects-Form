import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createAppsScriptHarness } from "./apps-script-harness";
import type { WorkbookDiff } from "./sheet-diff";
import type { WorkbookSnapshot } from "./sheet-snapshot";
import { loadSharedFixtureDefinition } from "../scenarios/shared-catalog";
import type { ScenarioDefinition } from "../scenarios/types";

type Harness = ReturnType<typeof createAppsScriptHarness>;

export interface ScenarioRunReport {
  clientContext: ReturnType<Harness["bootstrapClient"]>["clientContext"];
  fixture: Record<string, unknown>;
  result: unknown;
  error: unknown;
  before: Record<string, WorkbookSnapshot>;
  after: Record<string, WorkbookSnapshot>;
  diff: Record<string, WorkbookDiff>;
  events: ReturnType<Harness["getEvents"]>;
}

function serializeValue(value: unknown): unknown {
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
      Object.entries(value as Record<string, unknown>).map(([key, entry]) => [
        key,
        serializeValue(entry)
      ])
    );
  }

  return value ?? null;
}

function readScenarioFixture(scenario: ScenarioDefinition, workspaceRoot = process.cwd()) {
  try {
    return loadSharedFixtureDefinition(resolveScenarioFixtureName(scenario), workspaceRoot) as {
      referrers?: Array<Record<string, unknown>>;
    };
  } catch {
    const source = readFileSync(resolve(workspaceRoot, scenario.fixture), "utf8");
    return JSON.parse(source) as {
      referrers?: Array<Record<string, unknown>>;
    };
  }
}

export function resolveScenarioFixtureName(scenario: Pick<ScenarioDefinition, "name" | "fixtureName">) {
  return scenario.fixtureName ?? scenario.name;
}

function normalizeScenarioForHarness(
  scenario: ScenarioDefinition,
  workspaceRoot = process.cwd()
) {
  const fixture = readScenarioFixture(scenario, workspaceRoot);
  if (typeof scenario.payload === "string") {
    return scenario;
  }

  const payload = { ...scenario.payload } as Record<string, unknown>;
  const fixtureToken = fixture.referrers?.[0]?.referralToken;
  if (fixtureToken && Object.prototype.hasOwnProperty.call(payload, "Friendly Referral Token")) {
    payload["Friendly Referral Token"] = String(fixtureToken);
  }

  return {
    ...scenario,
    payload
  };
}

function seedScenarioUuid(harness: Harness, scenario: ScenarioDefinition) {
  const submissionId = scenario.expected.result;
  const match = typeof submissionId === "string" ? /^SUB-(\d{8})$/.exec(submissionId) : null;
  if (!match) {
    return;
  }

  const suffix = match[1];
  harness.setUuidSequence([`${suffix}-aaaa-bbbb-cccc-${suffix}`]);
}

export function runHarnessScenario(
  scenario: ScenarioDefinition,
  { workspaceRoot = process.cwd() }: { workspaceRoot?: string } = {}
) {
  const harness = createAppsScriptHarness();
  const normalizedScenario = normalizeScenarioForHarness(scenario, workspaceRoot);
  seedScenarioUuid(harness, normalizedScenario);
  const report = harness.runScenario(normalizedScenario) as ScenarioRunReport;
  return {
    ...report,
    fixture: readScenarioFixture(normalizedScenario, workspaceRoot) as Record<string, unknown>
  };
}

export function serializeHarnessScenarioReport(report: ScenarioRunReport) {
  return {
    ...report,
    error: report.error ? serializeValue(report.error) : null
  };
}
