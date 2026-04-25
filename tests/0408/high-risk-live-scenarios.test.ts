import { describe, expect, it } from "vitest";
import { createAppsScriptHarness } from "./helpers/apps-script-harness";
import { runHarnessScenario } from "./helpers/run-scenario";
import { findScenario } from "./scenarios/types";

function appendReferrerRow(
  harness: ReturnType<typeof createAppsScriptHarness>,
  client: ReturnType<ReturnType<typeof createAppsScriptHarness>["bootstrapClient"]>,
  values: unknown[]
) {
  harness.workbooks.get(client.masterDataId)!.getSheetByName("Referrers")!.appendRow(values);
}

describe("0408 high-risk + live scenario coverage", () => {
  it("re-runs onboarding against an existing workspace without duplicating QR folders", () => {
    const report = runHarnessScenario(findScenario("onboarding.rerun-existing-workspace"));

    expect(report.error).toBeUndefined();
    expect(report.result).toMatchObject({
      clientId: "client-0408",
      primaryFolderId: expect.any(String),
      masterDataId: expect.any(String),
      configsId: expect.any(String),
      emailSettingsId: expect.any(String),
      logsId: expect.any(String)
    });
    expect(
      report.events.filter(
        (event) => event.source === "DriveApp" && event.action === "createFolder"
      )
    ).toHaveLength(4);
  });

  it("repairs missing required sheets when onboarding is re-run against a malformed workspace", () => {
    const report = runHarnessScenario(findScenario("onboarding.missing-sheet-recovery"));

    expect(report.error).toBeUndefined();
    expect(report.after[report.clientContext.masterDataId].sheets.Referrers).toBeDefined();
    expect(report.after[report.clientContext.logsId].sheets.Errors).toBeDefined();
    expect(
      report.after[report.clientContext.masterDataId].sheets.Referrers.headers
    ).toContain("Friendly Referral Token");
    expect(report.after[report.clientContext.logsId].sheets.Errors.headers).toContain("Reason");
  });

  it("logs share failures without failing the overall onboarding-sharing step", () => {
    const report = runHarnessScenario(findScenario("onboarding.share-failures-logged"));

    expect(report.error).toBeUndefined();
    expect(report.after[report.clientContext.logsId].sheets.Errors.rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          "Script Name": "shareClientWorkbooks_"
        })
      ])
    );
  });

  it("re-runs single-row referral link generation and skips the already-generated link on the second pass", () => {
    const report = runHarnessScenario(findScenario("referral.rerun-single-link-generation"));

    expect(report.error).toBeUndefined();
    expect(report.result).toEqual({
      processed: 0,
      skipped: 1
    });
    expect(
      report.events.filter(
        (event) =>
          event.source === "SpreadsheetApp" &&
          event.action === "setValue" &&
          event.sheetName === "Referrers"
      )
    ).toHaveLength(5);
    expect(
      report.after[report.clientContext.masterDataId].sheets.Referrers.rows[0]
    ).toMatchObject({
      "Customer ID": "CUST-R01",
      "Friendly Referral Token": expect.any(String),
      "Referral Link": expect.stringContaining("?ref="),
      "Link Generated": true,
      Status: "Invited"
    });
  });

  it("runs the follow-up trigger wrapper through the shared scenario catalog", () => {
    const report = runHarnessScenario(findScenario("trigger.follow-up-wrapper"));

    expect(report.error).toBeUndefined();
    expect(report.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "SpreadsheetApp",
          action: "appendRow",
          sheetName: "System Log"
        })
      ])
    );
  });

  it("guards menu dispatch when no active client is set in runtime properties", () => {
    const report = runHarnessScenario(findScenario("admin.no-active-client-menu"));

    expect(report.error).toBeUndefined();
    expect(report.result).toBeUndefined();
    expect(
      Object.values(report.diff).every((workbookDiff) =>
        Object.values(workbookDiff).every(
          (sheetDiff) => sheetDiff.addedRows.length === 0 && sheetDiff.changedCells.length === 0
        )
      )
    ).toBe(true);
  });

  it("blocks shared paused-menu scenarios without mutating client workbooks", () => {
    const report = runHarnessScenario(findScenario("admin.paused-menu"));

    expect(report.error).toBeUndefined();
    expect(report.after[report.clientContext.masterDataId].sheets.Referrers.rows[0]).toMatchObject({
      "Customer ID": "CUST-PAUSE-01",
      "Welcome Email Sent": false,
      Status: "Invited"
    });
    Object.entries(report.diff).forEach(([, workbookDiff]) => {
      Object.entries(workbookDiff).forEach(([sheetName, sheetDiff]) => {
        if (sheetName === "Audit Log") {
          return;
        }
        expect(sheetDiff.addedRows.length).toBe(0);
        expect(sheetDiff.changedCells.length).toBe(0);
      });
    });
  });

  it("runs the multi-property doPost scenario end-to-end through the shared harness catalog", () => {
    const report = runHarnessScenario(findScenario("submission.multi-property-valid"));

    expect(report.error).toBeUndefined();
    expect(report.result).toMatchObject({
      ok: true,
      submissionId: "SUB-00000003",
      replayed: false
    });
    expect(report.after[report.clientContext.masterDataId].sheets.Prospects.rows).toHaveLength(3);
  });

  it("rejects invalid envelope signatures in the shared doPost scenario catalog", () => {
    const report = runHarnessScenario(findScenario("submission.envelope-invalid-signature"));

    expect(report.error).toBeUndefined();
    expect(report.result).toMatchObject({
      ok: false,
      code: "unauthorized"
    });
  });

  it("supports sandbox doPost dry-run requests without persisting submissions", () => {
    const report = runHarnessScenario(findScenario("submission.dry-run"));

    expect(report.error).toBeUndefined();
    expect(report.result).toMatchObject({
      ok: true,
      submissionId: "SUB-00000009",
      replayed: false
    });
    expect(report.after[report.clientContext.masterDataId].sheets.Prospects.rows).toHaveLength(0);
  });

  it("retries only the unsent welcome-email rows on a later rerun", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    appendReferrerRow(harness, client, [
      "CUST-W01",
      "First",
      "Success",
      "success@example.com",
      "5551111111",
      "Standard Customers",
      "1 Main St",
      "TOKEN-W01",
      "SEC-W01",
      "https://ref.example.com/?ref=TOKEN-W01",
      "https://drive.test/file/qr-w01",
      true,
      true,
      false,
      "Invited",
      0,
      0,
      0
    ]);
    appendReferrerRow(harness, client, [
      "CUST-W02",
      "Second",
      "Retry",
      "retry@example.com",
      "5552222222",
      "Standard Customers",
      "2 Main St",
      "TOKEN-W02",
      "SEC-W02",
      "https://ref.example.com/?ref=TOKEN-W02",
      "https://drive.test/file/qr-w02",
      true,
      true,
      false,
      "Invited",
      0,
      0,
      0
    ]);

    harness.setMailQuota(100);
    harness.setSendEmailImplementation((to) => {
      if (to === "retry@example.com") {
        throw new Error("simulated send failure");
      }
    });

    harness.call("sendWelcomeEmailsForClient", client.clientContext);
    expect(harness.sentEmails.map((email) => email.to)).toEqual(["success@example.com"]);

    harness.setSendEmailImplementation(() => {});
    harness.call("sendWelcomeEmailsForClient", client.clientContext);

    expect(harness.sentEmails.map((email) => email.to)).toEqual([
      "success@example.com",
      "retry@example.com"
    ]);
    expect(harness.call("getReferrerById", client.clientContext, "CUST-W01")).toMatchObject({
      "Welcome Email Sent": true
    });
    expect(harness.call("getReferrerById", client.clientContext, "CUST-W02")).toMatchObject({
      "Welcome Email Sent": true
    });
  });

  it("logs QR failures and continues processing later rows in the same batch", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    appendReferrerRow(harness, client, [
      "CUST-Q01",
      "Fail",
      "Primary",
      "fail@example.com",
      "5553333333",
      "Standard Customers",
      "1 Main St",
      "TOKEN-Q01",
      "SEC-Q01",
      "https://ref.example.com/fail",
      "",
      true,
      false,
      false,
      "Invited",
      0,
      0,
      0
    ]);
    appendReferrerRow(harness, client, [
      "CUST-Q02",
      "Pass",
      "Secondary",
      "pass@example.com",
      "5554444444",
      "Standard Customers",
      "2 Main St",
      "TOKEN-Q02",
      "SEC-Q02",
      "https://ref.example.com/pass",
      "",
      true,
      false,
      false,
      "Invited",
      0,
      0,
      0
    ]);

    harness.setFetchImplementation((url) => {
      if (url.includes("fail")) {
        throw new Error("simulated fetch failure");
      }

      return {
        getHeaders() {
          return { "Content-Type": "image/png" };
        },
        getBlob() {
          return {
            setName(name: string) {
              return { name };
            }
          };
        }
      };
    });

    expect(harness.call("generateQRCodesForClient", client.clientContext)).toEqual({
      processed: 1,
      skipped: 1
    });
    expect(harness.getSheetValues(client.logsId, "Errors")).toEqual(
      expect.arrayContaining([
        expect.arrayContaining(["generateQRCodeForReferrer"])
      ])
    );
  });

  it("fails loudly when the referrers sheet is missing before a bulk-link run", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();
    const masterWorkbook = harness.workbooks.get(client.masterDataId)!;

    masterWorkbook.deleteSheet("Referrers");

    expect(() =>
      harness.call("generateReferralLinksForClient", client.clientContext)
    ).toThrow(/getLastRow/i);
  });

  it("rejects unauthorized setup attempts before creating workspace assets", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    harness.setActiveEmail("unauthorized@example.com");

    expect(() =>
      harness.call("masterSetupForClient", {
        ...client.clientContext,
        adminEmail: ""
      })
    ).toThrow(/Admin email is not allowlisted/i);
  });

  it("ensures legend tabs are seeded idempotently in all client workbooks", () => {
    const report = runHarnessScenario(findScenario("setup.ensure-legend-tabs"));
    
    expect(report.error).toBeUndefined();
    expect(report.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "SpreadsheetApp",
          action: "insertSheet",
          sheetName: "Legend"
        })
      ])
    );
  });

  it("dispatches scheduled triggers to all active clients instead of globally", () => {
    const report = runHarnessScenario(findScenario("trigger.multi-client-trigger-dispatch"));
    
    expect(report.error).toBeUndefined();
    expect(report.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "SpreadsheetApp",
          action: "appendRow",
          sheetName: "System Log"
        })
      ])
    );
  });

  it("safely extracts sidebar data across all KPIs and tabs without throwing on missing configurations", () => {
    const report = runHarnessScenario(findScenario("sidebar.get-data-with-kpis"));

    expect(report.error).toBeUndefined();
    expect(report.result).toMatchObject({
      job: null,
      kpis: expect.any(Object)
    });
  });
});
