import { describe, expect, it } from "vitest";
import { createAppsScriptHarness } from "./helpers/apps-script-harness";

describe("0408 TestSupport entrypoints", () => {
  it("loads TestSupport explicitly rather than from the default harness bundle", () => {
    const defaultHarness = createAppsScriptHarness();
    const harness = createAppsScriptHarness({ autoLoad: false });

    expect(defaultHarness.context.testResetSandbox).toBeUndefined();
    expect(harness.context.testResetSandbox).toBeUndefined();

    harness.setScriptProperty("SENDLY_TEST_MODE", "1");
    harness.loadScripts(["TestSupport.js"]);

    expect(typeof harness.context.assertTestMode_).toBe("function");
    expect(typeof harness.context.testResetSandbox).toBe("function");
    expect(typeof harness.context.testRunScenario).toBe("function");
    expect(typeof harness.context.testExportWorkbookState).toBe("function");
    expect(typeof harness.context.testExportEventTrace).toBe("function");
    expect(() => harness.call("assertTestMode_")).not.toThrow();
  });

  it("resets a dirty workspace back to the base client fixture", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    harness.workbooks.get(client.masterDataId)!.getSheetByName("Prospects")!.appendRow([
      "SUB-DIRTY",
      new Date("2026-04-09T00:00:00.000Z"),
      "TOKEN1234",
      "",
      "",
      "",
      "",
      "Dirty",
      "Row",
      "dirty@example.com",
      "5550000000",
      "1 Main St",
      "",
      "Submitted",
      false,
      false,
      false,
      false,
      "None",
      false,
      false,
      "Clean",
      ""
    ]);

    harness.setScriptProperty("SENDLY_TEST_MODE", "1");
    harness.loadScripts(["TestSupport.js"]);

    const resetReport = harness.call("testResetSandbox", "base-client") as {
      fixtureName: string;
      clientContext: { clientId: string; masterDataId: string };
      workbookState: {
        workbooks: Record<string, { sheets: Record<string, { rows: unknown[] }> }>;
      };
      eventTrace: { events: Array<{ source: string; action: string }> };
    };
    const exportedTrace = harness.call("testExportEventTrace") as {
      events: Array<{ source: string; action: string }>;
    };

    expect(resetReport.fixtureName).toBe("base-client");
    expect(resetReport.clientContext.clientId).toBe("client-0408");
    expect(resetReport.workbookState.workbooks[client.masterDataId].sheets.Prospects.rows).toHaveLength(0);
    expect(resetReport.eventTrace.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "TestSupport",
          action: "resetSandbox"
        })
      ])
    );
    expect(exportedTrace.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "TestSupport",
          action: "resetSandbox"
        })
      ])
    );

    harness.call("testRunScenario", "admin.unauthorized-menu");
    expect(harness.context.__getTestSessionEmails()).toMatchObject({
      activeEmail: "not-an-admin@example.com",
      effectiveEmail: "not-an-admin@example.com"
    });

    harness.call("testResetSandbox", "base-client");
    expect(harness.context.__getTestSessionEmails()).toMatchObject({
      activeEmail: "admin@example.com",
      effectiveEmail: "admin@example.com"
    });
  });

  it("throws immediately outside test mode for workbook and event exports", () => {
    const harness = createAppsScriptHarness({ autoLoad: false });

    harness.loadScripts(["TestSupport.js"]);

    expect(() => harness.call("testResetSandbox", "base-client")).toThrow(/SENDLY_TEST_MODE/i);
    expect(() => harness.call("testRunScenario", "submission.valid-clean")).toThrow(
      /SENDLY_TEST_MODE/i
    );
    expect(() => harness.call("testExportWorkbookState")).toThrow(/SENDLY_TEST_MODE/i);
    expect(() => harness.call("testExportEventTrace")).toThrow(/SENDLY_TEST_MODE/i);
  });

  it("runs the throttled-repeat scenario with diff-derived sheet events", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    harness.setScriptProperty("SENDLY_TEST_MODE", "1");
    harness.setUuidSequence(["00000002-aaaa-bbbb-cccc-000000000002"]);
    harness.loadScripts(["TestSupport.js"]);

    const report = harness.call("testRunScenario", "submission.throttled-repeat") as {
      scenarioName: string;
      functionName: string;
      ok: boolean;
      result: string;
      eventTrace: { events: Array<{ source: string; action: string }> };
      workbookState: {
        workbooks: Record<string, { sheets: Record<string, { rows: unknown[] }> }>;
      };
    };

    expect(report.scenarioName).toBe("submission.throttled-repeat");
    expect(report.functionName).toBe("registerProspect");
    expect(report.ok).toBe(true);
    expect(report.result).toBe("SUB-00000002");
    expect(report.workbookState.workbooks[client.masterDataId].sheets.Prospects.rows).toHaveLength(2);
    expect(report.eventTrace.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "SpreadsheetApp",
          action: "appendRow",
          sheetName: "Prospects"
        })
      ])
    );
  });

  it("applies the unauthorized-menu fixture session override in the harness", () => {
    const harness = createAppsScriptHarness();

    harness.bootstrapClient();
    harness.setScriptProperty("SENDLY_TEST_MODE", "1");
    harness.loadScripts(["TestSupport.js"]);

    const report = harness.call("testRunScenario", "admin.unauthorized-menu") as {
      scenarioName: string;
      ok: boolean;
      result: undefined;
      eventTrace: { events: Array<{ source: string; action: string }> };
      workbookState: {
        clientContext: { clientId: string };
      };
    };

    expect(report.scenarioName).toBe("admin.unauthorized-menu");
    expect(report.ok).toBe(true);
    expect(report.result).toBeNull();
    expect(report.workbookState.clientContext.clientId).toBe("client-0408");
    // dispatchMenuAction now writes an ACCESS_DENIED row to the Master Registry
    // Audit Log on unauthorized attempts. The diff-based event builder surfaces
    // that as an appendRow event on the "Audit Log" sheet.
    expect(report.eventTrace.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "SpreadsheetApp",
          action: "appendRow",
          sheetName: "Audit Log"
        })
      ])
    );
  });

  it("exports legend and ownership metadata for onboarding scenarios", () => {
    const harness = createAppsScriptHarness();
    harness.bootstrapClient();
    harness.setScriptProperty("SENDLY_TEST_MODE", "1");
    harness.loadScripts(["TestSupport.js"]);

    const report = harness.call("testRunScenario", "onboarding.full-client-setup") as {
      workbookState: {
        workbooks: Record<
          string,
          {
            sheets: Record<
              string,
              {
                rows?: Array<Record<string, unknown>>;
                headerBackgrounds?: string[];
                protections?: Array<{ rangeA1: string }>;
              }
            >;
          }
        >;
      };
      clientContext: {
        masterDataId: string;
        configsId: string;
      };
    };

    const masterDataWorkbook = report.workbookState.workbooks[report.clientContext.masterDataId];
    const configsWorkbook = report.workbookState.workbooks[report.clientContext.configsId];

    expect(masterDataWorkbook.sheets.Legend.rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ Meaning: "Editable" }),
        expect.objectContaining({ Meaning: "System Managed" }),
        expect.objectContaining({ Meaning: "Derived" })
      ])
    );
    expect(masterDataWorkbook.sheets.Referrers.headerBackgrounds).toEqual(
      expect.arrayContaining(["#ffffff", "#d9eaf7", "#e6e6e6"])
    );
    expect(masterDataWorkbook.sheets.Referrers.protections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ rangeA1: "H2:N1000" })
      ])
    );
    expect(configsWorkbook.sheets.Dashboard.protections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ rangeA1: "A2:C1000" })
      ])
    );
  });
});
