import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";
import type {
  ScenarioDefinition,
  ScenarioExpectedResult,
  ScenarioPayload
} from "./types";

const defaultWorkspaceRoot = process.cwd();
const sharedCatalogCache = new Map<string, SharedCatalogState>();

type SharedScenarioRecord = {
  fixtureName: string;
  functionName: string;
  payload: ScenarioPayload;
  repeatCount?: number;
  expected: ScenarioExpectedResult;
};

type SharedCatalogState = {
  fixtures: Record<string, unknown>;
  scenarios: ScenarioDefinition[];
};

function cloneSharedValue<T>(value: T): T {
  const structuredCloner = (globalThis as typeof globalThis & {
    structuredClone?: <U>(input: U) => U;
  }).structuredClone;
  return structuredCloner ? structuredCloner(value) : value;
}

function fixturePathForName(workspaceRoot: string, name: string) {
  if (name === "base-client") {
    return resolve(workspaceRoot, "tests/0408/fixtures/base-client.json");
  }

  const [group, leaf] = name.split(".");
  if (group && leaf) {
    return resolve(workspaceRoot, "tests/0408/fixtures", group, `${leaf}.json`);
  }

  return resolve(workspaceRoot, "tests/0408/fixtures", `${name}.json`);
}

function loadSharedState(workspaceRoot = defaultWorkspaceRoot) {
  const resolvedWorkspaceRoot = resolve(workspaceRoot);
  const cached = sharedCatalogCache.get(resolvedWorkspaceRoot);
  if (cached) {
    return cached;
  }

  const testSupportPath = resolve(resolvedWorkspaceRoot, "0408/TestSupport.js");
  const context = vm.createContext({ console });
  context.globalThis = context;
  vm.runInContext(readFileSync(testSupportPath, "utf8"), context, {
    filename: testSupportPath
  });

  const fixtures = context.TEST_FIXTURES_ as Record<string, unknown> | undefined;
  const scenarios = context.TEST_SCENARIOS_ as Record<string, SharedScenarioRecord> | undefined;

  if (!fixtures || !scenarios) {
    throw new Error("Unable to load shared TestSupport catalog");
  }

  const cachedState = {
    fixtures: cloneSharedValue(fixtures),
    scenarios: Object.entries(scenarios).map(([name, scenario]) => ({
      name,
      fixtureName: scenario.fixtureName,
      fixture: fixturePathForName(resolvedWorkspaceRoot, scenario.fixtureName ?? name),
      functionName: scenario.functionName,
      payload: cloneSharedValue(scenario.payload),
      repeatCount: scenario.repeatCount,
      expected: cloneSharedValue(scenario.expected)
    }))
  };

  sharedCatalogCache.set(resolvedWorkspaceRoot, cachedState);
  return cachedState;
}

export function loadSharedFixtureDefinition(name: string, workspaceRoot = defaultWorkspaceRoot) {
  const sharedState = loadSharedState(workspaceRoot);
  const fixture = sharedState.fixtures[name];
  if (!fixture) {
    throw new Error(`Unknown shared fixture: ${name}`);
  }

  return cloneSharedValue(fixture);
}

export function loadSharedScenarioCatalog(workspaceRoot = defaultWorkspaceRoot) {
  return loadSharedState(workspaceRoot).scenarios.map((scenario) => cloneSharedValue(scenario));
}
