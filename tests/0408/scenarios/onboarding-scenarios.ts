import type { ScenarioDefinition } from "./types";

export const onboardingScenarios: ScenarioDefinition[] = [
  {
    name: "onboarding.full-client-setup",
    fixture: "tests/0408/fixtures/onboarding/full-client-setup.json",
    functionName: "masterSetupForClient",
    payload: {},
    expected: {
      result: undefined,
      sheetDiffSummary: {
        "Client Registry": {
          addedRows: 0,
          changedCells: 1
        }
      },
      eventTraceAssertions: [
        {
          source: "DriveApp",
          action: "createFolder"
        },
        {
          source: "SpreadsheetApp",
          action: "create"
        }
      ],
      sideEffects: {
        email: "no-op",
        drive: "create",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  }
];
