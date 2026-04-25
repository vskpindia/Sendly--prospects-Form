import type { ScenarioDefinition } from "./types";

export const adminScenarios: ScenarioDefinition[] = [
  {
    name: "admin.unauthorized-menu",
    fixture: "tests/0408/fixtures/admin/unauthorized-menu.json",
    functionName: "dispatchMenuAction",
    payload: "refreshDashboard",
    expected: {
      result: undefined,
      sheetDiffSummary: {
        Referrers: {
          addedRows: 0,
          changedCells: 0
        }
      },
      eventTraceAssertions: [],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  }
];
