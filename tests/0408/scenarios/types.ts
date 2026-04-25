import { loadSharedScenarioCatalog } from "./shared-catalog";

export type ScenarioOutcome = "return" | "throw";
export type ScenarioSideEffectState = "send" | "write" | "call" | "create" | "no-op";
export type ScenarioPayload = Record<string, unknown> | string;

export interface ScenarioExpectedResult {
  result?: string | undefined;
  error?: string;
  sheetDiffSummary: Record<
    string,
    {
      addedRows?: number;
      changedCells?: number;
    }
  >;
  eventTraceAssertions: Array<{
    source: string;
    action: string;
    sheetName?: string;
  }>;
  sideEffects: {
    email?: ScenarioSideEffectState;
    drive?: ScenarioSideEffectState;
    urlFetch?: ScenarioSideEffectState;
    triggers?: ScenarioSideEffectState;
  };
}

export interface ScenarioDefinition {
  name: string;
  fixtureName?: string;
  fixture: string;
  functionName: string;
  payload: ScenarioPayload;
  repeatCount?: number;
  expected: ScenarioExpectedResult;
}

export const allScenarios: ScenarioDefinition[] = loadSharedScenarioCatalog();

export function findScenario(name: string) {
  const scenario = allScenarios.find((item) => item.name === name);
  if (!scenario) {
    throw new Error(`Unknown scenario: ${name}`);
  }

  return scenario;
}
