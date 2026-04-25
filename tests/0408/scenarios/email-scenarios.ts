import type { ScenarioDefinition } from "./types";

export const emailScenarios: ScenarioDefinition[] = [
  {
    name: "email.bulk-welcome-with-partial-failure",
    fixture: "tests/0408/fixtures/email/bulk-welcome-with-partial-failure.json",
    functionName: "sendWelcomeEmailsForClient",
    payload: {},
    expected: {
      result: undefined,
      sheetDiffSummary: {
        Referrers: {
          addedRows: 0,
          changedCells: 2
        },
        Errors: {
          addedRows: 1,
          changedCells: 0
        },
        "Job Status": {
          addedRows: 1,
          changedCells: 0
        }
      },
      eventTraceAssertions: [
        {
          source: "GmailApp",
          action: "sendEmail"
        }
      ],
      sideEffects: {
        email: "send",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  {
    name: "email.template-rendering",
    fixture: "tests/0408/fixtures/email/template-rendering.json",
    functionName: "renderTemplate",
    payload: {
      templateCode: "welcome",
      mergeData: {
        referrer_first_name: "Template",
        referrer_full_name: "Template Test",
        referral_link: "https://referrals.example.com/?ref=TTOKEN01"
      }
    },
    expected: {
      result: undefined,
      sheetDiffSummary: {},
      eventTraceAssertions: [],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  {
    name: "email.test-dispatch-menu",
    fixture: "tests/0408/fixtures/email/bulk-welcome-with-partial-failure.json",
    functionName: "dispatchMenuAction",
    payload: "sendWelcomeEmails",
    expected: {
      result: undefined,
      sheetDiffSummary: {},
      eventTraceAssertions: [],
      sideEffects: {
        email: "send",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  }
];
