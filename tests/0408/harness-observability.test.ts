import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { createAppsScriptHarness } from "./helpers/apps-script-harness";
import { findScenario } from "./scenarios/types";

function seedReferrerRow(harness: ReturnType<typeof createAppsScriptHarness>) {
  const client = harness.bootstrapClient();
  const workbook = harness.workbooks.get(client.masterDataId);
  if (!workbook) {
    throw new Error("Missing seeded workbook");
  }

  const sheet = workbook.getSheetByName("Referrers");
  if (!sheet) {
    throw new Error("Missing seeded referrers sheet");
  }

  sheet.appendRow([
    "C-001",
    "Mia",
    "Stone",
    "mia@example.com",
    "+1 555 000 0000",
    "Standard Customers",
    "1 Main St",
    "VALIDTOKEN1",
    "SEC-001",
    "https://example.com/?ref=VALIDTOKEN1",
    "https://drive.test/file/qr-001",
    true,
    true,
    false,
    "Active",
    2,
    1,
    0.5
  ]);

  return client;
}

describe("0408 harness observability", () => {
  let harness: ReturnType<typeof createAppsScriptHarness>;

  beforeEach(() => {
    harness = createAppsScriptHarness();
  });

  it("records spreadsheet, drive, mail, fetch, and trigger events", () => {
    const client = seedReferrerRow(harness);
    harness.setUuidSequence(["00000001-aaaa-bbbb-cccc-000000000001"]);
    harness.setMailQuota(100);
    harness.setFetchImplementation((url) => ({
      getHeaders() {
        return { "Content-Type": "image/png" };
      },
      getBlob() {
        return {
          name: "",
          contentType: "image/png",
          setName(name: string) {
            this.name = name;
            return this;
          }
        };
      },
      url
    }));

    harness.call("registerProspect", client.clientContext, {
      "Friendly Referral Token": "VALIDTOKEN1",
      "Prospect First Name": "Jordan",
      "Prospect Last Name": "Lee",
      "Prospect Email": "jordan@example.com",
      "Prospect Phone": "(555) 222-3333",
      "Property Address": "9 Elm St",
      Comments: "Needs follow-up"
    });
    harness.call("sendWelcomeEmailForClient", client.clientContext, "C-001");
    harness.call("generateQRCodeForReferrer", client.clientContext, "C-001", "https://example.com", "Standard Customers");
    harness.call("backupSystemLog", client.clientContext);
    harness.call("installApprovedTriggers", client.clientContext);
    harness.call("deleteManagedTriggers");

    const tempWorkbook = harness.createWorkbook({
      id: "temp-workbook",
      name: "Temp Workbook",
      sheetNames: []
    });
    tempWorkbook.insertSheet("Scratch");

    const prospectsSheet = harness.workbooks.get(client.masterDataId)!.getSheetByName("Prospects")!;
    prospectsSheet.getRange(2, 1, 1, 2).setValues([
      ["SUB-EXTRA", "Submitted"]
    ]);

    const events = harness.getEvents();

    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "SpreadsheetApp",
          action: "appendRow",
          sheetName: "Prospects"
        }),
        expect.objectContaining({
          source: "SpreadsheetApp",
          action: "setValue",
          sheetName: "Referrers"
        }),
        expect.objectContaining({
          source: "GmailApp",
          action: "sendEmail"
        }),
        expect.objectContaining({
          source: "UrlFetchApp",
          action: "fetch"
        }),
        expect.objectContaining({
          source: "DriveApp",
          action: "createFile"
        }),
        expect.objectContaining({
          source: "ScriptApp",
          action: "createTrigger"
        }),
        expect.objectContaining({
          source: "ScriptApp",
          action: "deleteTrigger"
        }),
        expect.objectContaining({
          source: "SpreadsheetApp",
          action: "setValues",
          sheetName: "Prospects"
        }),
        expect.objectContaining({
          source: "SpreadsheetApp",
          action: "insertSheet",
          sheetName: "Scratch"
        })
      ])
    );
  });

  it("clears events and snapshots workbook state", () => {
    const client = seedReferrerRow(harness);
    harness.call("registerProspect", client.clientContext, {
      "Friendly Referral Token": "VALIDTOKEN1",
      "Prospect First Name": "Jordan",
      "Prospect Last Name": "Lee",
      "Prospect Email": "jordan@example.com",
      "Prospect Phone": "(555) 222-3333",
      "Property Address": "9 Elm St"
    });

    expect(harness.getEvents().length).toBeGreaterThan(0);
    expect(harness.getWorkbookSnapshot(client.masterDataId)).toMatchObject({
      sheets: {
        Prospects: expect.objectContaining({
          headers: expect.arrayContaining(["Submission ID", "Prospect Email"])
        })
      }
    });

    harness.clearEvents();
    expect(harness.getEvents()).toEqual([]);
  });

  it("runs a catalog scenario and returns a report with diffs and events", () => {
    harness.setUuidSequence(["00000001-aaaa-bbbb-cccc-000000000001"]);
    const scenario = findScenario("submission.valid-clean");
    const report = harness.runScenario({
      ...scenario,
      payload: {
        ...(scenario.payload as Record<string, unknown>),
        "Friendly Referral Token": "VALIDTOKEN1"
      }
    });

    expect(report.error).toBeUndefined();
    expect(report.diff[report.clientContext.masterDataId].Prospects.addedRows).toHaveLength(1);
    expect(report.before[report.clientContext.masterDataId]).toBeDefined();
    expect(report.before[report.clientContext.configsId]).toBeDefined();
    expect(report.before[report.clientContext.emailSettingsId]).toBeDefined();
    expect(report.before[report.clientContext.logsId]).toBeDefined();
    expect(report.after[report.clientContext.masterDataId]).toBeDefined();
    expect(report.after[report.clientContext.configsId]).toBeDefined();
    expect(report.after[report.clientContext.emailSettingsId]).toBeDefined();
    expect(report.after[report.clientContext.logsId]).toBeDefined();
    expect(report.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "SpreadsheetApp",
          action: "appendRow",
          sheetName: "Prospects"
        })
      ])
    );
    expect(report.before[report.clientContext.masterDataId]).toMatchObject({
      sheets: {
        Prospects: expect.any(Object)
      }
    });
    expect(report.after[report.clientContext.masterDataId]).toMatchObject({
      sheets: {
        Prospects: expect.any(Object)
      }
    });
  });

  it("captures cross-workbook diffs for config changes", () => {
    harness.setUuidSequence(["00000001-aaaa-bbbb-cccc-000000000001"]);

    const scenario = findScenario("submission.valid-clean");
    const report = harness.runScenario({
      ...scenario,
      payload: {
        ...(scenario.payload as Record<string, unknown>),
        "Friendly Referral Token": "VALIDTOKEN1"
      }
    });
    const { clientContext } = report;

    expect(report.before[clientContext.masterDataId]).toBeDefined();
    expect(report.before[clientContext.configsId]).toBeDefined();
    expect(report.before[clientContext.emailSettingsId]).toBeDefined();
    expect(report.before[clientContext.logsId]).toBeDefined();
    expect(report.after[clientContext.masterDataId]).toBeDefined();
    expect(report.after[clientContext.configsId]).toBeDefined();
    expect(report.after[clientContext.emailSettingsId]).toBeDefined();
    expect(report.after[clientContext.logsId]).toBeDefined();
    expect(report.diff[clientContext.masterDataId]).toBeDefined();
    expect(report.diff[clientContext.configsId]).toBeDefined();
    expect(report.diff[clientContext.emailSettingsId]).toBeDefined();
    expect(report.diff[clientContext.logsId]).toBeDefined();
  });

  it("honors fixture seed selection and keeps referrer defaults independent from prospect payload", () => {
    const tempRoot = mkdtempSync(join(tmpdir(), "sendly-0408-"));
    const seedPath = join(tempRoot, "custom-seed.json");
    const fixturePath = join(tempRoot, "scenario.json");

    writeFileSync(
      seedPath,
      JSON.stringify(
        {
          clientId: "client-seeded",
          clientName: "Seeded Client",
          adminEmail: "seeded@example.com",
          backupAdminEmails: ["backup@example.com"],
          approvedLibraryVersion: "2026.04.09",
          environment: "sandbox",
          featureFlags: ["submissions"],
          intakeDomain: "seeded.example.com"
        },
        null,
        2
      ),
      "utf8"
    );
    writeFileSync(
      fixturePath,
      JSON.stringify(
        {
          seed: seedPath,
          referrers: [{}],
          prospects: []
        },
        null,
        2
      ),
      "utf8"
    );

    const report = harness.runScenario({
      name: "seeded-register-prospect",
      fixture: fixturePath,
      functionName: "registerProspect",
      payload: {
        "Friendly Referral Token": "VALIDTOKEN1",
        "Prospect First Name": "Jordan",
        "Prospect Last Name": "Lee",
        "Prospect Email": "jordan@example.com",
        "Prospect Phone": "(555) 222-3333",
        "Property Address": "9 Elm St"
      },
      expected: {
        result: "SUB-00000001",
        sheetDiffSummary: {},
        eventTraceAssertions: [],
        sideEffects: {
          email: "no-op",
          drive: "no-op",
          urlFetch: "no-op",
          triggers: "no-op"
        }
      }
    });

    expect(report.clientContext.clientId).toBe("client-seeded");
    const referrerRows = report.before[report.clientContext.masterDataId].sheets.Referrers.rows;
    expect(referrerRows).toHaveLength(1);
    expect(referrerRows[0]).toMatchObject({
      "First Name": "Ava",
      "Last Name": "Stone",
      Email: "ava@example.com",
      Phone: "5551234567",
      "Property Address": "1 Main St",
      "Friendly Referral Token": "VALIDTOKEN1"
    });
    expect(referrerRows[0]).not.toMatchObject({
      "First Name": "Jordan",
      "Last Name": "Lee",
      Email: "jordan@example.com",
      Phone: "(555) 222-3333",
      "Property Address": "9 Elm St"
    });
  });
});
