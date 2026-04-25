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

    // Verify QR category folder creation events (masterSetupForClient creates
    // one folder per customer category under the primary folder)
    const driveEvents = report.events.filter(
      (e) => e.source === "DriveApp" && e.action === "createFolder"
    );
    expect(driveEvents.length).toBeGreaterThan(0);

    // Verify the 4 required workbooks were processed and their IDs are in the result.
    // Note: in the harness, bootstrapClient pre-creates these workbooks, so
    // createOrVerifyWorkbook_ finds them via getFilesByName and opens them
    // rather than creating new ones. What matters is that the returned context
    // has valid workbook IDs.
    expect(String(ctx.masterDataId)).toMatch(/master-/);
    expect(String(ctx.configsId)).toMatch(/configs-/);
    expect(String(ctx.emailSettingsId)).toMatch(/email-/);
    expect(String(ctx.logsId)).toMatch(/logs-/);

    // Verify registry was updated with the new lifecycle status. masterSetupForClient
    // now auto-promotes the client to "Active" after verifySetupForClient_ passes, so
    // menu actions can run immediately without an operator hand-edit in the Registry.
    expect(report.diff).toBeDefined();
    expect(ctx.lifecycleStatus).toBe("Active");

    // masterSetupForClient should also share the created workbooks using the
    // per-workbook role map.
    expect(
      report.events.some(
        (e) => e.source === "DriveApp" && e.action === "addViewer"
      )
    ).toBe(true);
    expect(
      report.events.some(
        (e) => e.source === "DriveApp" && e.action === "addEditor"
      )
    ).toBe(true);
  });

  it("adds legend tabs plus ownership colors and protected ranges during onboarding", () => {
    const report = runHarnessScenario(findScenario("onboarding.full-client-setup"));
    const masterDataWorkbook = report.after[report.clientContext.masterDataId] as any;
    const configsWorkbook = report.after[report.clientContext.configsId] as any;
    const emailWorkbook = report.after[report.clientContext.emailSettingsId] as any;
    const logsWorkbook = report.after[report.clientContext.logsId] as any;

    expect(masterDataWorkbook.sheets.Legend.rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          Meaning: "Editable"
        }),
        expect.objectContaining({
          Meaning: "System Managed"
        }),
        expect.objectContaining({
          Meaning: "Derived"
        })
      ])
    );
    expect(configsWorkbook.sheets.Legend).toBeDefined();
    expect(emailWorkbook.sheets.Legend).toBeDefined();
    expect(logsWorkbook.sheets.Legend).toBeDefined();

    expect(masterDataWorkbook.sheets.Referrers.headerBackgrounds).toEqual(
      expect.arrayContaining(["#ffffff", "#d9eaf7", "#e6e6e6"])
    );
    expect(masterDataWorkbook.sheets.Referrers.headerBackgrounds[0]).toBe("#ffffff");
    expect(masterDataWorkbook.sheets.Referrers.headerBackgrounds[7]).toBe("#d9eaf7");
    expect(masterDataWorkbook.sheets.Referrers.headerBackgrounds[17]).toBe("#e6e6e6");
    expect(masterDataWorkbook.sheets.Referrers.protections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ rangeA1: "H2:N1000" }),
        expect.objectContaining({ rangeA1: "P2:R1000" })
      ])
    );

    expect(configsWorkbook.sheets.Dashboard.headerBackgrounds).toEqual([
      "#e6e6e6",
      "#e6e6e6",
      "#e6e6e6"
    ]);
    expect(configsWorkbook.sheets.Dashboard.protections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ rangeA1: "A2:C1000" })
      ])
    );

    expect(emailWorkbook.sheets["Merge Variables"].headerBackgrounds).toEqual([
      "#e6e6e6",
      "#e6e6e6",
      "#e6e6e6"
    ]);
    expect(emailWorkbook.sheets["Merge Variables"].protections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ rangeA1: "A2:C1000" })
      ])
    );

    expect(logsWorkbook.sheets["Job Status"].headerBackgrounds).toEqual([
      "#d9eaf7",
      "#d9eaf7",
      "#d9eaf7",
      "#d9eaf7",
      "#d9eaf7",
      "#d9eaf7",
      "#d9eaf7",
      "#d9eaf7",
      "#d9eaf7",
      "#d9eaf7"
    ]);
    expect(logsWorkbook.sheets["Job Status"].protections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ rangeA1: "A2:J1000" })
      ])
    );
  });
});
