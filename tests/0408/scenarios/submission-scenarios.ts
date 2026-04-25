import type { ScenarioDefinition } from "./types";

export const submissionScenarios: ScenarioDefinition[] = [
  {
    name: "submission.valid-clean",
    fixture: "tests/0408/fixtures/submission/valid-clean.json",
    functionName: "registerProspect",
    payload: {
      "Friendly Referral Token": "TOKEN1234",
      "Prospect First Name": "Jordan",
      "Prospect Last Name": "Lee",
      "Prospect Email": "Jordan@example.com",
      "Prospect Phone": "(555) 222-3333",
      "Property Address": "9 Elm St",
      Comments: "Needs follow-up"
    },
    expected: {
      result: "SUB-00000001",
      sheetDiffSummary: {
        Prospects: {
          addedRows: 1,
          changedCells: 0
        }
      },
      eventTraceAssertions: [
        {
          source: "SpreadsheetApp",
          action: "appendRow",
          sheetName: "Prospects"
        }
      ],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  {
    name: "submission.throttled-repeat",
    fixture: "tests/0408/fixtures/submission/throttled-repeat.json",
    functionName: "registerProspect",
    payload: {
      "Friendly Referral Token": "TOKEN1234",
      "Prospect First Name": "Jordan",
      "Prospect Last Name": "Lee",
      "Prospect Email": "throttle@example.com",
      "Prospect Phone": "(555) 222-3333",
      "Property Address": "9 Elm St",
      Comments: "Needs follow-up"
    },
    expected: {
      result: "SUB-00000002",
      sheetDiffSummary: {
        Prospects: {
          addedRows: 1,
          changedCells: 0
        }
      },
      eventTraceAssertions: [
        {
          source: "SpreadsheetApp",
          action: "appendRow",
          sheetName: "Prospects"
        }
      ],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  {
    name: "submission.invalid-token",
    fixture: "tests/0408/fixtures/submission/invalid-token.json",
    functionName: "registerProspect",
    payload: {
      "Friendly Referral Token": "NOPE1234",
      "Prospect First Name": "Jordan",
      "Prospect Last Name": "Lee",
      "Prospect Email": "jordan@example.com",
      "Prospect Phone": "(555) 222-3333",
      "Property Address": "9 Elm St",
      Comments: "Needs follow-up"
    },
    expected: {
      error: "Invalid referral token",
      sheetDiffSummary: {
        Prospects: {
          addedRows: 0,
          changedCells: 0
        }
      },
      eventTraceAssertions: [
        {
          source: "SpreadsheetApp",
          action: "appendRow",
          sheetName: "Errors"
        }
      ],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  }
];
