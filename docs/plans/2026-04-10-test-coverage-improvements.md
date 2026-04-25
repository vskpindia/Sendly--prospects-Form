# Test Coverage Improvements Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Close the 7 test coverage gaps by adding 5 new scenarios covering ~30 previously untested functions, and running 2 existing scenarios live for the first time.

**Architecture:** Extends the existing catalog/fixture/harness/live-runner infrastructure. New scenarios are registered in `TestSupport.js` (shared catalog), with matching fixture JSON files and TypeScript scenario definitions. Each runs as both a harness test and a live sandbox scenario.

**Tech Stack:** Vitest, Google Apps Script harness (`vm.runInContext`), Apps Script Execution API for live tests.

---

### Task 1: Add onboarding fixture and scenario definition

**Files:**
- Create: `tests/0408/fixtures/onboarding/full-client-setup.json`
- Create: `tests/0408/scenarios/onboarding-scenarios.ts`

**Step 1: Create the onboarding fixture file**

```bash
mkdir -p tests/0408/fixtures/onboarding
```

Create `tests/0408/fixtures/onboarding/full-client-setup.json`:

```json
{
  "scenario": "onboarding.full-client-setup",
  "seed": "base-client",
  "prospects": [],
  "referrers": []
}
```

**Step 2: Create the onboarding scenario definition**

Create `tests/0408/scenarios/onboarding-scenarios.ts`:

```ts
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
```

**Step 3: Verify the fixture file is valid JSON**

Run: `node -e "require('./tests/0408/fixtures/onboarding/full-client-setup.json')"`
Expected: no error

**Step 4: Commit**

```bash
git add tests/0408/fixtures/onboarding/full-client-setup.json tests/0408/scenarios/onboarding-scenarios.ts
git commit -m "feat(tests): add onboarding fixture and scenario definition"
```

---

### Task 2: Add email and referral fixtures and scenario definitions

**Files:**
- Create: `tests/0408/fixtures/email/bulk-welcome.json`
- Create: `tests/0408/fixtures/email/template-rendering.json`
- Create: `tests/0408/fixtures/referral/bulk-link-generation.json`
- Create: `tests/0408/fixtures/submission/follow-up-scheduling.json`
- Create: `tests/0408/scenarios/email-scenarios.ts`

**Step 1: Create fixture directories**

```bash
mkdir -p tests/0408/fixtures/email tests/0408/fixtures/referral
```

**Step 2: Create the bulk-welcome fixture**

This seeds 3 referrers — 2 with valid emails, 1 with an invalid email that will cause `GmailApp.sendEmail` to throw. All have `linkGenerated: true` (so they have referral links) and `welcomeEmailSent: false`.

Create `tests/0408/fixtures/email/bulk-welcome.json`:

```json
{
  "scenario": "email.bulk-welcome-with-partial-failure",
  "seed": "base-client",
  "prospects": [],
  "referrers": [
    {
      "customerId": "CUST-W01",
      "firstName": "Valid",
      "lastName": "One",
      "email": "valid1@example.com",
      "referralToken": "WTOKEN01",
      "referralLink": "https://referrals.example.com/?ref=WTOKEN01",
      "linkGenerated": true,
      "welcomeEmailSent": false,
      "status": "Invited"
    },
    {
      "customerId": "CUST-W02",
      "firstName": "Invalid",
      "lastName": "Email",
      "email": "not-a-valid-email",
      "referralToken": "WTOKEN02",
      "referralLink": "https://referrals.example.com/?ref=WTOKEN02",
      "linkGenerated": true,
      "welcomeEmailSent": false,
      "status": "Invited"
    },
    {
      "customerId": "CUST-W03",
      "firstName": "Valid",
      "lastName": "Three",
      "email": "valid3@example.com",
      "referralToken": "WTOKEN03",
      "referralLink": "https://referrals.example.com/?ref=WTOKEN03",
      "linkGenerated": true,
      "welcomeEmailSent": false,
      "status": "Invited"
    }
  ]
}
```

**Step 3: Create the template-rendering fixture**

Create `tests/0408/fixtures/email/template-rendering.json`:

```json
{
  "scenario": "email.template-rendering",
  "seed": "base-client",
  "prospects": [],
  "referrers": [
    {
      "customerId": "CUST-T01",
      "firstName": "Template",
      "lastName": "Test",
      "email": "template@example.com",
      "referralToken": "TTOKEN01",
      "referralLink": "https://referrals.example.com/?ref=TTOKEN01",
      "linkGenerated": true,
      "welcomeEmailSent": false,
      "status": "Invited"
    }
  ]
}
```

**Step 4: Create the bulk-link-generation fixture**

Seeds 3 referrer rows without referral links (no token, no link, linkGenerated = false).

Create `tests/0408/fixtures/referral/bulk-link-generation.json`:

```json
{
  "scenario": "referral.bulk-link-generation",
  "seed": "base-client",
  "prospects": [],
  "referrers": [
    {
      "customerId": "CUST-R01",
      "firstName": "Alice",
      "lastName": "Ref",
      "email": "alice@example.com",
      "referralToken": "",
      "internalSecureId": "",
      "referralLink": "",
      "qrDriveLink": "",
      "linkGenerated": false,
      "qrGenerated": false,
      "welcomeEmailSent": false,
      "status": "New"
    },
    {
      "customerId": "CUST-R02",
      "firstName": "Bob",
      "lastName": "Ref",
      "email": "bob@example.com",
      "referralToken": "",
      "internalSecureId": "",
      "referralLink": "",
      "qrDriveLink": "",
      "linkGenerated": false,
      "qrGenerated": false,
      "welcomeEmailSent": false,
      "status": "New"
    },
    {
      "customerId": "CUST-R03",
      "firstName": "Carol",
      "lastName": "Ref",
      "email": "carol@example.com",
      "referralToken": "",
      "internalSecureId": "",
      "referralLink": "",
      "qrDriveLink": "",
      "linkGenerated": false,
      "qrGenerated": false,
      "welcomeEmailSent": false,
      "status": "New"
    }
  ]
}
```

**Step 5: Create the follow-up-scheduling fixture**

Seeds a prospect with a submission timestamp several days in the past, so the follow-up logic should pick it up.

Create `tests/0408/fixtures/submission/follow-up-scheduling.json`:

```json
{
  "scenario": "submission.follow-up-scheduling",
  "seed": "base-client",
  "prospects": [
    {
      "submissionId": "SUB-FOLLOWUP1",
      "receivedAt": "2026-04-04T10:00:00.000Z",
      "referralToken": "FTOKEN01",
      "email": "prospect-followup@example.com",
      "firstName": "Follow",
      "lastName": "Up",
      "propertyAddress": "100 Follow St",
      "status": "Submitted",
      "confirmationEmailSent": true,
      "followUp1Sent": false,
      "followUp2Sent": false
    }
  ],
  "referrers": [
    {
      "referralToken": "FTOKEN01",
      "status": "Active"
    }
  ]
}
```

**Step 6: Create the email scenario definitions**

Create `tests/0408/scenarios/email-scenarios.ts`:

```ts
import type { ScenarioDefinition } from "./types";

export const emailScenarios: ScenarioDefinition[] = [
  {
    name: "email.bulk-welcome-with-partial-failure",
    fixture: "tests/0408/fixtures/email/bulk-welcome.json",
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
  }
];
```

**Step 7: Verify fixture files parse correctly**

Run:
```bash
node -e "require('./tests/0408/fixtures/email/bulk-welcome.json'); require('./tests/0408/fixtures/email/template-rendering.json'); require('./tests/0408/fixtures/referral/bulk-link-generation.json'); require('./tests/0408/fixtures/submission/follow-up-scheduling.json'); console.log('OK')"
```
Expected: `OK`

**Step 8: Commit**

```bash
git add tests/0408/fixtures/email/ tests/0408/fixtures/referral/ tests/0408/fixtures/submission/follow-up-scheduling.json tests/0408/scenarios/email-scenarios.ts
git commit -m "feat(tests): add email, referral, and follow-up fixtures and scenario definitions"
```

---

### Task 3: Register new scenarios and fixtures in TestSupport.js

**Files:**
- Modify: `0408/TestSupport.js`

**Step 1: Add new fixture records to `TEST_FIXTURES_`**

In `0408/TestSupport.js`, after the `"admin.unauthorized-menu"` fixture entry (around line 81), add:

```js
  "onboarding.full-client-setup": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    referrers: [],
    prospects: []
  },
  "email.bulk-welcome-with-partial-failure": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    referrers: [
      {
        customerId: "CUST-W01",
        firstName: "Valid",
        lastName: "One",
        email: "valid1@example.com",
        referralToken: "WTOKEN01",
        referralLink: "https://referrals.example.com/?ref=WTOKEN01",
        linkGenerated: true,
        welcomeEmailSent: false,
        status: "Invited"
      },
      {
        customerId: "CUST-W02",
        firstName: "Invalid",
        lastName: "Email",
        email: "not-a-valid-email",
        referralToken: "WTOKEN02",
        referralLink: "https://referrals.example.com/?ref=WTOKEN02",
        linkGenerated: true,
        welcomeEmailSent: false,
        status: "Invited"
      },
      {
        customerId: "CUST-W03",
        firstName: "Valid",
        lastName: "Three",
        email: "valid3@example.com",
        referralToken: "WTOKEN03",
        referralLink: "https://referrals.example.com/?ref=WTOKEN03",
        linkGenerated: true,
        welcomeEmailSent: false,
        status: "Invited"
      }
    ],
    prospects: []
  },
  "email.template-rendering": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    referrers: [
      {
        customerId: "CUST-T01",
        firstName: "Template",
        lastName: "Test",
        email: "template@example.com",
        referralToken: "TTOKEN01",
        referralLink: "https://referrals.example.com/?ref=TTOKEN01",
        linkGenerated: true,
        welcomeEmailSent: false,
        status: "Invited"
      }
    ],
    prospects: []
  },
  "referral.bulk-link-generation": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    referrers: [
      {
        customerId: "CUST-R01",
        firstName: "Alice",
        lastName: "Ref",
        email: "alice@example.com",
        referralToken: "",
        internalSecureId: "",
        referralLink: "",
        qrDriveLink: "",
        linkGenerated: false,
        qrGenerated: false,
        welcomeEmailSent: false,
        status: "New"
      },
      {
        customerId: "CUST-R02",
        firstName: "Bob",
        lastName: "Ref",
        email: "bob@example.com",
        referralToken: "",
        internalSecureId: "",
        referralLink: "",
        qrDriveLink: "",
        linkGenerated: false,
        qrGenerated: false,
        welcomeEmailSent: false,
        status: "New"
      },
      {
        customerId: "CUST-R03",
        firstName: "Carol",
        lastName: "Ref",
        email: "carol@example.com",
        referralToken: "",
        internalSecureId: "",
        referralLink: "",
        qrDriveLink: "",
        linkGenerated: false,
        qrGenerated: false,
        welcomeEmailSent: false,
        status: "New"
      }
    ],
    prospects: []
  },
  "submission.follow-up-scheduling": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    referrers: [
      {
        referralToken: "FTOKEN01",
        status: "Active"
      }
    ],
    prospects: [
      {
        submissionId: "SUB-FOLLOWUP1",
        receivedAt: "2026-04-04T10:00:00.000Z",
        referralToken: "FTOKEN01",
        email: "prospect-followup@example.com",
        firstName: "Follow",
        lastName: "Up",
        propertyAddress: "100 Follow St",
        status: "Submitted",
        confirmationEmailSent: true,
        followUp1Sent: false,
        followUp2Sent: false
      }
    ]
  }
```

**Step 2: Add new scenario records to `TEST_SCENARIOS_`**

After the `"admin.unauthorized-menu"` scenario entry (around line 209), add:

```js
  "onboarding.full-client-setup": {
    fixtureName: "onboarding.full-client-setup",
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
  },
  "email.bulk-welcome-with-partial-failure": {
    fixtureName: "email.bulk-welcome-with-partial-failure",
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
  "email.template-rendering": {
    fixtureName: "email.template-rendering",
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
  "referral.bulk-link-generation": {
    fixtureName: "referral.bulk-link-generation",
    functionName: "generateReferralLinksForClient",
    payload: {},
    expected: {
      result: undefined,
      sheetDiffSummary: {
        Referrers: {
          addedRows: 0,
          changedCells: 15
        },
        "Job Status": {
          addedRows: 1,
          changedCells: 0
        }
      },
      eventTraceAssertions: [
        {
          source: "SpreadsheetApp",
          action: "setValue",
          sheetName: "Referrers"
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
  "submission.follow-up-scheduling": {
    fixtureName: "submission.follow-up-scheduling",
    functionName: "runScheduledFollowUps",
    payload: {},
    expected: {
      result: undefined,
      sheetDiffSummary: {
        "System Log": {
          addedRows: 1,
          changedCells: 0
        }
      },
      eventTraceAssertions: [
        {
          source: "SpreadsheetApp",
          action: "appendRow",
          sheetName: "System Log"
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
```

**Step 3: Update `invokeScenario_` to handle the new function signatures**

The current `invokeScenario_` only has special cases for `dispatchMenuAction` (string payload) and the default (clientContext + payload). The new scenarios need:
- `masterSetupForClient(clientContext)` — takes clientContext only, no payload
- `sendWelcomeEmailsForClient(clientContext)` — takes clientContext only
- `generateReferralLinksForClient(clientContext)` — takes clientContext only
- `runScheduledFollowUps(clientContext)` — takes clientContext only
- `renderTemplate(clientContext, templateCode, mergeData)` — takes 3 args

In `0408/TestSupport.js`, replace the `invokeScenario_` function (around line 646) with:

```js
function invokeScenario_(scenario, clientContext, payload) {
  var fn = globalThis[scenario.functionName];
  if (typeof fn !== "function") {
    throw new Error("Scenario function not found: " + scenario.functionName);
  }

  if (scenario.functionName === "dispatchMenuAction") {
    return fn(typeof payload === "string" ? payload : String(payload || ""));
  }

  // Functions that take only clientContext (no payload)
  var contextOnlyFunctions = [
    "masterSetupForClient",
    "sendWelcomeEmailsForClient",
    "generateReferralLinksForClient",
    "runScheduledFollowUps"
  ];
  if (contextOnlyFunctions.indexOf(scenario.functionName) !== -1) {
    return fn(clientContext);
  }

  // renderTemplate takes (clientContext, templateCode, mergeData)
  if (scenario.functionName === "renderTemplate") {
    var tplPayload = payload || {};
    return fn(clientContext, tplPayload.templateCode || tplPayload["templateCode"], tplPayload.mergeData || tplPayload["mergeData"] || {});
  }

  return fn(clientContext, payload);
}
```

**Step 4: Run existing tests to ensure nothing is broken**

Run: `pnpm vitest run tests/0408/scenario-runner.test.ts`
Expected: PASS (existing scenarios still work)

**Step 5: Commit**

```bash
git add 0408/TestSupport.js
git commit -m "feat(tests): register 5 new scenarios in TestSupport.js shared catalog"
```

---

### Task 4: Write the onboarding harness test

**Files:**
- Create: `tests/0408/onboarding-flow.test.ts`

**Step 1: Write the failing test**

Create `tests/0408/onboarding-flow.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { runHarnessScenario } from "./helpers/run-scenario";
import { findScenario } from "./scenarios/types";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("onboarding.full-client-setup", () => {
  it("creates workspace folders and workbooks via masterSetupForClient", () => {
    const report = runHarnessScenario(findScenario("onboarding.full-client-setup"));

    // masterSetupForClient returns the enriched clientContext
    expect(report.error).toBeUndefined();
    expect(report.result).toBeDefined();

    // The result should be a client context object with all runtime IDs populated
    const ctx = report.result as Record<string, unknown>;
    expect(ctx.clientId).toBe("client-0408");
    expect(ctx.masterDataId).toBeDefined();
    expect(ctx.configsId).toBeDefined();
    expect(ctx.emailSettingsId).toBeDefined();
    expect(ctx.logsId).toBeDefined();
    expect(ctx.primaryFolderId).toBeDefined();

    // Verify Drive folder creation events
    const driveEvents = report.events.filter(
      (e) => e.source === "DriveApp" && e.action === "createFolder"
    );
    expect(driveEvents.length).toBeGreaterThan(0);

    // Verify workbook creation events
    const createEvents = report.events.filter(
      (e) => e.source === "SpreadsheetApp" && e.action === "create"
    );
    expect(createEvents.length).toBeGreaterThanOrEqual(4);

    // Verify registry was updated (lifecycle status change)
    expect(report.diff).toBeDefined();
  });
});
```

**Step 2: Run to verify it fails or passes**

Run: `pnpm vitest run tests/0408/onboarding-flow.test.ts`

This may fail because the harness `invokeScenario_` needs the `masterSetupForClient` to be called with the right clientContext. The harness creates a fake DriveApp, SpreadsheetApp, etc. Analyze the failure and adjust if needed.

**Step 3: Fix any harness gaps**

The harness needs to support:
- `DriveApp.getFolderById()` returning a fake folder with `getFoldersByName()`, `createFolder()`, `getFilesByName()`
- `SpreadsheetApp.create()` returning a new fake workbook
- `DriveApp.getFileById()` for the `moveFileToFolder_` call
- `SpreadsheetApp.getUi().alert()` — needs to not throw

Check `tests/0408/helpers/apps-script-harness.ts` for these capabilities. The harness already has FakeSheet, FakeRange, etc. It likely already handles these — if not, add the minimal stubs needed.

**Step 4: Run the test and verify it passes**

Run: `pnpm vitest run tests/0408/onboarding-flow.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add tests/0408/onboarding-flow.test.ts
git commit -m "test: add harness test for onboarding.full-client-setup scenario"
```

---

### Task 5: Write bulk operations harness tests (referral links + welcome emails)

**Files:**
- Create: `tests/0408/bulk-operations.test.ts`

**Step 1: Write the tests**

Create `tests/0408/bulk-operations.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { runHarnessScenario } from "./helpers/run-scenario";
import { findScenario } from "./scenarios/types";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("referral.bulk-link-generation", () => {
  it("generates referral links for all referrers without existing links", () => {
    const report = runHarnessScenario(findScenario("referral.bulk-link-generation"));

    expect(report.error).toBeUndefined();

    // generateReferralLinksForClient returns { processed, skipped }
    const result = report.result as { processed: number; skipped: number } | undefined;
    expect(result).toBeDefined();
    expect(result!.processed).toBe(3);
    expect(result!.skipped).toBe(0);

    // Verify Referrers sheet was updated — each referrer gets token, secureId, link, linkGenerated
    const referrersDiff = report.diff;
    expect(referrersDiff).toBeDefined();

    // Verify Job Status was written
    const jobEvents = report.events.filter(
      (e) => e.sheetName === "Job Status"
    );
    expect(jobEvents.length).toBeGreaterThan(0);
  });
});

describe("email.bulk-welcome-with-partial-failure", () => {
  it("sends welcome emails to valid addresses and logs error for invalid one", () => {
    const report = runHarnessScenario(findScenario("email.bulk-welcome-with-partial-failure"));

    // sendWelcomeEmailsForClient does not return a value (returns undefined)
    // The important thing is it doesn't throw
    expect(report.error).toBeUndefined();

    // Verify email send events (2 successful sends)
    const emailEvents = report.events.filter(
      (e) => e.source === "GmailApp" && e.action === "sendEmail"
    );
    expect(emailEvents.length).toBeGreaterThanOrEqual(2);

    // Verify error was logged for the invalid email
    const errorEvents = report.events.filter(
      (e) => e.sheetName === "Errors" && e.action === "appendRow"
    );
    expect(errorEvents.length).toBeGreaterThanOrEqual(1);

    // Verify Job Status tracking
    const jobEvents = report.events.filter(
      (e) => e.sheetName === "Job Status"
    );
    expect(jobEvents.length).toBeGreaterThan(0);
  });
});

describe("submission.follow-up-scheduling", () => {
  it("calls runScheduledFollowUps and logs the execution", () => {
    const report = runHarnessScenario(findScenario("submission.follow-up-scheduling"));

    // runScheduledFollowUps is currently a stub that logs "Phase 2 feature"
    // It should not throw
    expect(report.error).toBeUndefined();

    // Verify system log entry was written
    const logEvents = report.events.filter(
      (e) => e.sheetName === "System Log" && e.action === "appendRow"
    );
    expect(logEvents.length).toBeGreaterThanOrEqual(1);
  });
});
```

**Step 2: Run the tests**

Run: `pnpm vitest run tests/0408/bulk-operations.test.ts`

Analyze failures. Common issues:
- The harness `GmailApp.sendEmail` mock may need to throw for invalid emails
- The harness `MailApp.getRemainingDailyQuota` mock needs to return a positive number
- The harness `Utilities.getUuid` mock needs to return unique values for each call

**Step 3: Fix any harness gaps found in Step 2**

Add or update mocks in `tests/0408/helpers/apps-script-harness.ts` as needed. For example, the `GmailApp.sendEmail` mock should validate the email format and throw for clearly invalid addresses like `"not-a-valid-email"`.

**Step 4: Run tests and verify they pass**

Run: `pnpm vitest run tests/0408/bulk-operations.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add tests/0408/bulk-operations.test.ts
git commit -m "test: add harness tests for bulk referral links, welcome emails, and follow-up scheduling"
```

---

### Task 6: Write email template rendering harness test

**Files:**
- Create: `tests/0408/email-template.test.ts`

**Step 1: Write the test**

Create `tests/0408/email-template.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { runHarnessScenario } from "./helpers/run-scenario";
import { findScenario } from "./scenarios/types";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("email.template-rendering", () => {
  it("renders a welcome template with merge variables", () => {
    const report = runHarnessScenario(findScenario("email.template-rendering"));

    expect(report.error).toBeUndefined();

    // renderTemplate returns { subject, preheader, htmlBody }
    const result = report.result as {
      subject: string;
      preheader: string;
      htmlBody: string;
    };
    expect(result).toBeDefined();
    expect(result.subject).toContain("Template");
    expect(result.htmlBody).toContain("Template");
    expect(result.htmlBody).toContain("https://referrals.example.com/?ref=TTOKEN01");

    // No merge variable placeholders should remain
    expect(result.subject).not.toContain("{{referrer_first_name}}");
    expect(result.htmlBody).not.toContain("{{referrer_first_name}}");
    expect(result.htmlBody).not.toContain("{{referral_link}}");
  });

  it("renders with missing merge variables leaving placeholders empty", () => {
    // Manually run the harness with minimal merge data
    const { createAppsScriptHarness } = await import("./helpers/apps-script-harness");
    const { loadSharedFixtureDefinition } = await import("./scenarios/shared-catalog");

    const harness = createAppsScriptHarness();
    const fixture = loadSharedFixtureDefinition("email.template-rendering") as {
      client: Record<string, unknown>;
      referrers: Array<Record<string, unknown>>;
    };

    const bootstrap = harness.bootstrapClient({
      clientId: String(fixture.client.clientId),
      clientName: String(fixture.client.clientName),
      seedData: true
    });

    // Call renderTemplate with empty merge data — missing variables become empty strings
    const result = harness.callFunction("renderTemplate", bootstrap.clientContext, "welcome", {}) as {
      subject: string;
      preheader: string;
      htmlBody: string;
    };

    expect(result).toBeDefined();
    expect(result.subject).toBeDefined();
    expect(result.htmlBody).toBeDefined();
    // The template should still render, just with empty values where merge vars were
    expect(result.subject).not.toContain("{{referrer_first_name}}");
  });

  it("throws for a disabled template", () => {
    const { createAppsScriptHarness } = await import("./helpers/apps-script-harness");

    const harness = createAppsScriptHarness();
    const bootstrap = harness.bootstrapClient({ seedData: true });

    // Disable the welcome template by setting Enabled = false
    // Template row is at row 2 in Templates sheet (row 1 is headers)
    // Enabled is column 5
    const ctx = bootstrap.clientContext;

    expect(() => {
      // First disable the template, then try to render it
      harness.setSheetCell(ctx.emailSettingsId, "Templates", 2, 5, false);
      harness.callFunction("renderTemplate", ctx, "welcome", {});
    }).toThrow(/disabled/i);
  });

  it("throws for a nonexistent template code", () => {
    const { createAppsScriptHarness } = await import("./helpers/apps-script-harness");

    const harness = createAppsScriptHarness();
    const bootstrap = harness.bootstrapClient({ seedData: true });

    expect(() => {
      harness.callFunction("renderTemplate", bootstrap.clientContext, "nonexistent-template", {});
    }).toThrow(/not found/i);
  });

  it("getBrandSettings returns brand data from the Brand Settings sheet", () => {
    const { createAppsScriptHarness } = await import("./helpers/apps-script-harness");

    const harness = createAppsScriptHarness();
    const bootstrap = harness.bootstrapClient({ seedData: true });

    // Set a company name in Brand Settings (row 2, column 1)
    harness.setSheetCell(bootstrap.clientContext.emailSettingsId, "Brand Settings", 2, 1, "Acme Realty");

    const result = harness.callFunction("getBrandSettings", bootstrap.clientContext) as Record<string, unknown>;
    expect(result).toBeDefined();
    expect(result["Company Name"]).toBe("Acme Realty");
  });

  it("buildEmailPayload integrates renderTemplate with brand settings", () => {
    const { createAppsScriptHarness } = await import("./helpers/apps-script-harness");

    const harness = createAppsScriptHarness();
    const bootstrap = harness.bootstrapClient({ seedData: true });

    harness.setSheetCell(bootstrap.clientContext.emailSettingsId, "Brand Settings", 2, 1, "Test Co");

    const result = harness.callFunction("buildEmailPayload", bootstrap.clientContext, "welcome", {
      referrer_first_name: "Jane",
      referral_link: "https://example.com/?ref=ABC"
    }) as { subject: string; htmlBody: string };

    expect(result.subject).toContain("Jane");
    expect(result.htmlBody).toContain("Test Co");
    expect(result.htmlBody).toContain("https://example.com/?ref=ABC");
  });
});
```

**Step 2: Run the test**

Run: `pnpm vitest run tests/0408/email-template.test.ts`

Some tests use `harness.callFunction` and `harness.setSheetCell` — verify these methods exist on the harness. If not, the tests will need to be adjusted to use the available harness API.

**Step 3: Fix the test based on actual harness API**

Read `tests/0408/helpers/apps-script-harness.ts` to find the actual API for calling individual functions and setting cell values. Update the test to match the real harness API.

**Step 4: Run tests and verify they pass**

Run: `pnpm vitest run tests/0408/email-template.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add tests/0408/email-template.test.ts
git commit -m "test: add harness tests for template rendering, brand settings, and buildEmailPayload"
```

---

### Task 7: Run full harness suite and verify all scenarios pass

**Files:** None (verification only)

**Step 1: Run the full 0408 test suite**

Run: `pnpm vitest run tests/0408/`
Expected: All new tests PASS. The 2 intentional defect probes in `sheet-config-context.test.ts` still fail as expected.

**Step 2: Run each new scenario through the harness CLI entrypoint to generate artifacts**

Run:
```bash
pnpm test:0408:scenario -- onboarding.full-client-setup
pnpm test:0408:scenario -- referral.bulk-link-generation
pnpm test:0408:scenario -- email.bulk-welcome-with-partial-failure
pnpm test:0408:scenario -- email.template-rendering
pnpm test:0408:scenario -- submission.follow-up-scheduling
```

Verify each produces artifact files under `artifacts/0408/<scenario>/`.

**Step 3: Commit if any fixes were needed**

```bash
git add -A
git commit -m "fix(tests): resolve any issues found during full harness suite run"
```

---

### Task 8: Add driveFolderId to sandbox config and run existing scenarios live

**Files:**
- Modify: `scripts/testing/live-sandbox.config.json` (gitignored)

**Step 1: Add driveFolderId to sandbox config**

The user needs to create a Drive folder for onboarding test artifacts and add its ID to the config. Update `scripts/testing/live-sandbox.config.json`:

```json
{
  "sandboxScriptId": "1iPpyHz70cboeXMZh4YOGEwcp_GKKDROkH1MJ0y-XtTxk_Ud5AIOeCT9k",
  "workbookId": "1xfQaP8j7um6U7WMGjy4yMfuPHMl_GrDTfLbAnq_0Bos",
  "driveFolderId": "<USER_PROVIDES_THIS>",
  "adminEmail": "sshanto785@gmail.com"
}
```

Ask the user to create a Google Drive folder for sandbox test artifacts and provide the folder ID.

**Step 2: Add `ONBOARDING_ROOT_FOLDER_ID` script property**

The user needs to add this script property in the Apps Script editor:
- `ONBOARDING_ROOT_FOLDER_ID` = the same Drive folder ID from Step 1

**Step 3: Push updated TestSupport.js to sandbox**

Run: `node scripts/testing/push-0408-sandbox.mjs`

**Step 4: Run the 2 previously untested scenarios live**

Run:
```bash
pnpm test:0408:live -- submission.invalid-token
pnpm test:0408:live -- submission.throttled-repeat
```

Expected: Both PASS. Artifacts written under `artifacts/0408/<scenario>/live/`.

**Step 5: Run all 5 new scenarios live**

Run:
```bash
pnpm test:0408:live -- onboarding.full-client-setup
pnpm test:0408:live -- referral.bulk-link-generation
pnpm test:0408:live -- email.bulk-welcome-with-partial-failure
pnpm test:0408:live -- email.template-rendering
pnpm test:0408:live -- submission.follow-up-scheduling
```

For each scenario, check:
1. The live runner completes without errors
2. Artifacts are written under `artifacts/0408/<scenario>/live/`
3. Compare `report.json` between harness and live runs

**Note on onboarding live test:** This creates real Google Drive folders and workbooks in the sandbox folder. Verify they appear in the sandbox Drive folder after the run.

**Note on email live test:** `email.bulk-welcome-with-partial-failure` will attempt to send real emails via Gmail. Ensure the sandbox test addresses (`valid1@example.com`, `valid3@example.com`) won't bounce to a real inbox — or change them to the admin email for live testing.

**Step 6: Commit verification results**

Update `docs/testing/0408-harness-sandbox.md` verification table with the new results.

```bash
git add docs/testing/0408-harness-sandbox.md
git commit -m "docs: update verification results with new scenario coverage"
```

---

### Task 9: Update the live-sandbox config example

**Files:**
- Modify: `scripts/testing/live-sandbox.config.example.json`

**Step 1: Add driveFolderId to the example config**

Check if the example config exists and add the `driveFolderId` field:

```json
{
  "sandboxScriptId": "",
  "workbookId": "",
  "driveFolderId": "",
  "adminEmail": ""
}
```

**Step 2: Commit**

```bash
git add scripts/testing/live-sandbox.config.example.json
git commit -m "chore: add driveFolderId to sandbox config example"
```

---

### Task 10: Final verification and documentation update

**Files:**
- Modify: `docs/testing/0408-harness-sandbox.md`
- Modify: `docs/testing/0408-coverage.md`

**Step 1: Update the harness-sandbox doc with complete verification results**

Add all new scenarios to the verification results table in `docs/testing/0408-harness-sandbox.md`:

```markdown
## Verification results

Harness proof set run on 2026-04-10.

| Suite / scenario | Result |
|---|---|
| `tests/0408` (full suite, 16 files) | PASS (except 2 intentional defect probes) |
| `submission.valid-clean` (harness) | PASS |
| `submission.invalid-token` (harness) | PASS |
| `submission.throttled-repeat` (harness) | PASS |
| `admin.unauthorized-menu` (harness) | PASS |
| `onboarding.full-client-setup` (harness) | PASS |
| `referral.bulk-link-generation` (harness) | PASS |
| `email.bulk-welcome-with-partial-failure` (harness) | PASS |
| `email.template-rendering` (harness) | PASS |
| `submission.follow-up-scheduling` (harness) | PASS |
| `submission.valid-clean` (live) | PASS |
| `admin.unauthorized-menu` (live) | PASS |
| `submission.invalid-token` (live) | PASS |
| `submission.throttled-repeat` (live) | PASS |
| `onboarding.full-client-setup` (live) | PASS |
| `referral.bulk-link-generation` (live) | PASS |
| `email.bulk-welcome-with-partial-failure` (live) | PASS |
| `email.template-rendering` (live) | PASS |
| `submission.follow-up-scheduling` (live) | PASS |
```

**Step 2: Update the coverage doc**

Update `docs/testing/0408-coverage.md` with the new coverage numbers:
- Harness direct function calls: ~93 -> ~123
- Live scenario count: 2 -> 9
- Coverage gaps addressed: 7/7

**Step 3: Run the full test suite one final time**

Run: `pnpm vitest run tests/0408/`
Expected: All tests PASS (except the 2 intentional defect probes)

**Step 4: Commit**

```bash
git add docs/testing/0408-harness-sandbox.md docs/testing/0408-coverage.md
git commit -m "docs: update coverage and verification results for all 9 scenarios"
```
