import { beforeEach, describe, expect, it } from "vitest";
import { createAppsScriptHarness } from "./helpers/apps-script-harness";
import { runHarnessScenario } from "./helpers/run-scenario";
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
    "TOK-001",
    "SEC-001",
    "https://example.com/?ref=TOK-001",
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

function seedProspectRow(
  harness: ReturnType<typeof createAppsScriptHarness>,
  existingClient?: ReturnType<ReturnType<typeof createAppsScriptHarness>["bootstrapClient"]>
) {
  const client = existingClient ?? harness.bootstrapClient();
  const workbook = harness.workbooks.get(client.masterDataId);
  if (!workbook) {
    throw new Error("Missing seeded workbook");
  }

  const sheet = workbook.getSheetByName("Prospects");
  if (!sheet) {
    throw new Error("Missing seeded prospects sheet");
  }

  sheet.appendRow([
    "SUB-001",
    new Date("2026-04-08T10:00:00.000Z"),
    "TOK-001",
    "SEC-001",
    "C-001",
    "Mia",
    "Stone",
    "Ava",
    "Stone",
    "ava@example.com",
    "+1 555 123 4567",
    "1 Main St",
    "Need a quote",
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

  return client;
}

describe("0408 setup/admin operations", () => {
  let harness: ReturnType<typeof createAppsScriptHarness>;

  beforeEach(() => {
    harness = createAppsScriptHarness();
  });

  it("seeds the legacy workbook contracts and exposes constant/util helpers", () => {
    const client = harness.bootstrapClient();

    expect(harness.call("getWorkbookRoles")).toEqual({
      MASTER_DATA: "MASTER_DATA",
      CONFIGS: "CONFIGS",
      EMAIL_SETTINGS: "EMAIL_SETTINGS",
      LOGS: "LOGS"
    });
    expect(harness.call("getProspectStatuses")).toContain("Submitted");
    expect(harness.call("getDuplicateResults")).toEqual([
      "Clean",
      "Hard Duplicate",
      "Soft Flag"
    ]);
    expect(harness.call("getSmsFeatureState")).toEqual({
      enabled: false,
      mode: "placeholder"
    });
    expect(harness.call("buildSmsSchemaPlaceholder")).toEqual({
      provider: "",
      fromNumber: "",
      welcomeTemplate: "",
      followUp1Template: "",
      followUp2Template: ""
    });
    expect(harness.call("chunkArray", [1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(harness.call("toBoolean", "true")).toBe(true);
    expect(harness.call("isBlank", "   ")).toBe(true);

    const configHeaders = harness.getSheetValues(client.configsId, "Config")[0];
    const prospectHeaders = harness.getSheetValues(client.masterDataId, "Prospects")[0];
    const referrerHeaders = harness.getSheetValues(client.masterDataId, "Referrers")[0];

    expect(configHeaders).toEqual(
      expect.arrayContaining(["Base URL", "Batch Size", "Token Length", "Throttle Hours"])
    );
    expect(prospectHeaders).toEqual(
      expect.arrayContaining(["Submission ID", "Confirmation Email Sent", "Duplicate Check Result"])
    );
    expect(referrerHeaders).toEqual(
      expect.arrayContaining(["Customer ID", "Friendly Referral Token", "Welcome Email Sent"])
    );
  });

  it("seeds the Prospects sheet with the expanded 33-column Phase A schema", () => {
    const client = harness.bootstrapClient();
    const prospectHeaders = harness.getSheetValues(client.masterDataId, "Prospects")[0];

    expect(prospectHeaders).toHaveLength(33);
    expect(prospectHeaders).toEqual([
      "Submission ID",
      "Timestamp",
      "Friendly Referral Token",
      "Internal Secure ID",
      "Ref Customer ID",
      "Ref First Name",
      "Ref Last Name",
      "Prospect First Name",
      "Prospect Last Name",
      "Prospect Email",
      "Prospect Phone",
      "Property Address",
      "Comments",
      "Status",
      "Confirmation Email Sent",
      "Follow-Up 1 Sent",
      "Follow-Up 2 Sent",
      "Webhook Posted",
      "Reward Status",
      "Reward Issued",
      "Reward Notification Sent",
      "Duplicate Check Result",
      "Suspicious Flags",
      "Property Type",
      "Property Index",
      "Is Primary Protest",
      "Mailing Address",
      "Submitter Role",
      "Terms Agreed At",
      "Idempotency Key",
      "Source IP Hash",
      "Request Fingerprint",
      "Self-Reported Referral"
    ]);
  });

  it("creates the Token Index sheet lazily when the master registry is missing it", () => {
    const client = harness.bootstrapClient();
    const registryWorkbook = harness.workbooks.get(client.registryId)!;

    registryWorkbook.deleteSheet("Token Index");

    const tokenIndexSheet = harness.call("getTokenIndexSheet");
    expect(tokenIndexSheet.getName()).toBe("Token Index");
    expect(harness.getSheetValues(client.registryId, "Token Index")[0]).toEqual([
      "Friendly Referral Token",
      "Client ID",
      "Master Data ID"
    ]);
  });

  it("verifies setup and runtime identity helpers", () => {
    const client = harness.bootstrapClient();

    expect(() => harness.call("verifySetupForClient_", client.clientId)).not.toThrow();

    harness.setScriptProperty("CLIENT_ID", client.clientId);
    harness.setActiveEmail("owner@example.com");
    expect(harness.call("dispatchMenuAction", "refreshDashboard")).toBeUndefined();
  });

  it("runs the unauthorized admin menu scenario through the shared runner", async () => {
    const report = await runHarnessScenario(findScenario("admin.unauthorized-menu"));

    expect(report.result).toBeUndefined();
    expect(report.error).toBeUndefined();
    // Unauthorized dispatchMenuAction must not mutate any client workbook, but it
    // DOES write an ACCESS_DENIED row to the Master Registry Audit Log. Allow
    // diffs on that sheet only.
    Object.values(report.diff).forEach((workbookDiff) => {
      Object.entries(workbookDiff).forEach(([sheetName, sheetDiff]) => {
        if (sheetName === "Audit Log") {
          return;
        }
        expect(sheetDiff.addedRows.length).toBe(0);
        expect(sheetDiff.changedCells.length).toBe(0);
      });
    });
  });

  it.each(["Paused", "Disabled", "Archived"])(
    "blocks menu dispatch for %s clients before any client workbook mutation",
    (lifecycleStatus) => {
      const client = seedReferrerRow(harness);
      harness.setActiveEmail("owner@example.com");
      harness.setScriptProperty("CLIENT_ID", client.clientId);
      harness.call("updateClientRegistryRecord", client.clientId, {
        lifecycleStatus
      });
      harness.alerts.length = 0;
      harness.sentEmails.length = 0;
      harness.clearEvents();

      expect(harness.call("dispatchMenuAction", "sendWelcomeEmails")).toBeUndefined();

      expect(harness.sentEmails).toEqual([]);
      expect(harness.call("getReferrerById", client.clientContext, "C-001")).toMatchObject({
        "Welcome Email Sent": false,
        Status: "Active"
      });
      expect(harness.alerts[harness.alerts.length - 1]).toContain(lifecycleStatus);
      expect(harness.getSheetValues(client.registryId, "Audit Log")).toEqual(
        expect.arrayContaining([
          expect.arrayContaining(["MENU_BLOCKED"])
        ])
      );
    }
  );

  it("blocks paused clients in headless contexts without throwing when UI alerts are unavailable", () => {
    const client = seedReferrerRow(harness);
    harness.setActiveEmail("owner@example.com");
    harness.setScriptProperty("CLIENT_ID", client.clientId);
    harness.call("updateClientRegistryRecord", client.clientId, {
      lifecycleStatus: "Paused"
    });
    harness.alerts.length = 0;
    harness.sentEmails.length = 0;
    harness.setUiUnavailable();
    harness.clearEvents();

    expect(() => harness.call("dispatchMenuAction", "sendWelcomeEmails")).not.toThrow();

    expect(harness.alerts).toEqual([]);
    expect(harness.sentEmails).toEqual([]);
    expect(harness.call("getReferrerById", client.clientContext, "C-001")).toMatchObject({
      "Welcome Email Sent": false,
      Status: "Active"
    });
    expect(harness.getSheetValues(client.registryId, "Audit Log")).toEqual(
      expect.arrayContaining([
        expect.arrayContaining(["MENU_BLOCKED"])
      ])
    );
  });

  it("logs system, error, and security events with the expected shapes", () => {
    const client = harness.bootstrapClient();
    const logsWorkbook = harness.workbooks.get(client.logsId)!;
    const systemSheet = logsWorkbook.getSheetByName("System Log")!;
    const errorSheet = logsWorkbook.getSheetByName("Errors")!;

    harness.call("logSystemEvent", client.clientContext, {
      scriptName: "test-script",
      status: "Success",
      rowsProcessed: 3,
      rowsSkipped: 1,
      errors: 0,
      notes: "ok"
    });
    harness.call("logError", client.clientContext, {
      scriptName: "test-error",
      rowNumber: 7,
      customerId: "C-001",
      reason: "boom",
      payload: "raw"
    });
    harness.call("logSecurityEvent", client.clientContext, {
      reason: "blocked token",
      payload: "=SUM(A1:A2)"
    });

    expect(systemSheet.getLastRow()).toBe(2);
    expect(errorSheet.getLastRow()).toBe(3);
    expect(systemSheet.getRange(2, 3).getValue()).toBe("test-script");
    expect(errorSheet.getRange(2, 5).getValue()).toBe("boom");
    expect(errorSheet.getRange(3, 5).getValue()).toBe("blocked token");
    expect(errorSheet.getRange(3, 6).getValue()).toBe("'=SUM(A1:A2)");
  });

  it("tracks job lifecycle and current job state", () => {
    const client = harness.bootstrapClient();
    harness.setUuidSequence([
      "11111111-1111-4111-8111-111111111111",
      "22222222-2222-4222-8222-222222222222"
    ]);

    const jobId = harness.call<string>("startJob", client.clientContext, "Generate QR Codes", 5);
    harness.call("updateJobProgress", client.clientContext, jobId, 2, 1, 0, "halfway");
    expect(harness.call("getCurrentJobStatus", client.clientContext)).toMatchObject({
      jobId,
      jobType: "Generate QR Codes",
      status: "Running",
      totalRows: 5,
      processedRows: 2,
      skippedRows: 1,
      errors: 0,
      notes: "halfway"
    });

    harness.call("completeJob", client.clientContext, jobId, 5, 1, 0, "done");
    expect(harness.call("getCurrentJobStatus", client.clientContext)).toMatchObject({
      status: "Complete",
      processedRows: 5,
      skippedRows: 1,
      notes: "done"
    });

    const failedJobId = harness.call<string>("startJob", client.clientContext, "Refresh Dashboard", 1);
    harness.call("failJob", client.clientContext, failedJobId, 0, 1, 1, "broken");
    expect(harness.call("getCurrentJobStatus", client.clientContext)).toMatchObject({
      jobId: failedJobId,
      status: "Error",
      notes: "broken"
    });
  });

  it("sends welcome and confirmation emails and marks sheet state", () => {
    const client = seedReferrerRow(harness);
    seedProspectRow(harness, client);
    harness.setActiveEmail("owner@example.com");
    harness.setMailQuota(100);

    expect(harness.call("sendWelcomeEmailForClient", client.clientContext, "C-001")).toBe(true);
    expect(harness.sentEmails).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          to: "mia@example.com",
          subject: expect.stringContaining("Welcome")
        })
      ])
    );
    expect(harness.call("getReferrerById", client.clientContext, "C-001")["Welcome Email Sent"]).toBe(true);

    expect(harness.call("sendProspectConfirmationForClient", client.clientContext, "SUB-001")).toBe(true);
    expect(harness.sentEmails).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          to: "ava@example.com",
          subject: expect.stringContaining("referral submission")
        })
      ])
    );
    expect(harness.call("getProspectBySubmissionId", client.clientContext, "SUB-001")["Confirmation Email Sent"]).toBe(true);
  });

  it("processes the bulk welcome email job and sidebar/dashboard helpers", () => {
    const client = seedReferrerRow(harness);
    harness.setActiveEmail("owner@example.com");
    harness.setMailQuota(100);

    expect(harness.call("sendWelcomeEmailsForClient", client.clientContext)).toBeUndefined();
    expect(harness.call("getSidebarData")).toMatchObject({
      kpis: {
        totalReferrers: 1,
        activeLinks: 1,
        totalProspects: 0,
        emailsSent: 1
      }
    });
  });

  it("updates the dashboard and generates QR assets for referrers", () => {
    const client = seedReferrerRow(harness);
    harness.setFetchImplementation((url) => ({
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
    }));

    expect(harness.call("generateQRCodeForReferrer", client.clientContext, "C-001", "https://example.com/?ref=TOK-001", "Standard Customers")).toContain("https://drive.test/file/");
    expect(harness.call("generateQRCodesForClient", client.clientContext)).toMatchObject({
      processed: 0,
      skipped: 1
    });

    expect(harness.call("refreshDashboardForClient", client.clientContext)).toBeUndefined();
    const dashboardSheet = harness.workbooks.get(client.configsId)!.getSheetByName("Dashboard")!;
    expect(dashboardSheet.getRange("C2").getValue()).toBe(1);
    expect(dashboardSheet.getRange("C3").getValue()).toBe(1);
  });

  it("refreshDashboardForClient counts distinct submission ids across duplicate prospect rows", () => {
    const client = seedReferrerRow(harness);
    const prospectsSheet = harness.workbooks.get(client.masterDataId)!.getSheetByName("Prospects")!;
    const submissionId = "SUB-DUP-001";

    prospectsSheet.appendRow([
      submissionId,
      new Date("2026-04-08T10:00:00.000Z"),
      "TOK-001",
      "SEC-001",
      "C-001",
      "Mia",
      "Stone",
      "Ava",
      "Stone",
      "ava@example.com",
      "+1 555 123 4567",
      "9 Elm St",
      "Needs follow-up",
      "Won",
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
    prospectsSheet.appendRow([
      submissionId,
      new Date("2026-04-08T11:00:00.000Z"),
      "TOK-001",
      "SEC-001",
      "C-001",
      "Mia",
      "Stone",
      "Ava",
      "Stone",
      "ava@example.com",
      "+1 555 123 4567",
      "11 Oak St",
      "Needs follow-up",
      "Won",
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

    expect(harness.call("refreshDashboardForClient", client.clientContext)).toBeUndefined();

    const dashboardSheet = harness.workbooks.get(client.configsId)!.getSheetByName("Dashboard")!;
    const referrersSheet = harness.workbooks.get(client.masterDataId)!.getSheetByName("Referrers")!;

    expect(referrersSheet.getRange(2, 16).getValue()).toBe(1);
    expect(referrersSheet.getRange(2, 17).getValue()).toBe(1);
    expect(referrersSheet.getRange(2, 18).getValue()).toBe(1);
    expect(dashboardSheet.getRange("C4").getValue()).toBe(1);
  });

  it("installs approved triggers and routes menu dispatch through the runtime", () => {
    const client = seedReferrerRow(harness);
    harness.setActiveEmail("owner@example.com");
    harness.setScriptProperty("CLIENT_ID", client.clientId);

    harness.call("onOpen");
    expect(harness.menus).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          title: "Sendly Engine",
          items: expect.arrayContaining([
            expect.objectContaining({ label: "Onboard New Client", action: "showOnboardDialog" }),
            expect.objectContaining({ label: "Show Live Dashboard", action: "showSidebar" }),
            expect.objectContaining({ label: "Verify Setup", action: "verifyCurrentClientSetup" })
          ])
        })
      ])
    );

    harness.call("installApprovedTriggers", client.clientContext);
    expect(harness.createdTriggers.map((trigger) => trigger.handlerFunction)).toEqual(
      expect.arrayContaining([
        "resumeWelcomeEmailsTrigger",
        "backupSystemLogTrigger",
        "runScheduledFollowUpsTrigger"
      ])
    );
    expect(harness.scriptProperties.get(`TRIGGER_CLIENT_ID_${client.clientId}`)).toBe(client.clientId);

    harness.setActiveEmail("owner@example.com");
    expect(harness.call("dispatchMenuAction", "sendWelcomeEmails")).toBeUndefined();
    expect(harness.sentEmails.length).toBeGreaterThan(0);
  });

  it("backs up the system log and exposes setup verification failures", () => {
    const client = harness.bootstrapClient();
    const initialFiles = harness.folders.get(client.primaryFolderId)!.files.size;
    const logsWorkbook = harness.workbooks.get(client.logsId)!;
    logsWorkbook.getSheetByName("System Log")!.appendRow([
      "LOG-1",
      new Date("2026-04-08T00:00:00.000Z"),
      "seed",
      "Info",
      "",
      "",
      "",
      "",
      "seeded"
    ]);

    expect(harness.call("backupSystemLog", client.clientContext)).toBeUndefined();
    expect(harness.folders.get(client.primaryFolderId)!.files.size).toBe(initialFiles + 1);
    expect(() =>
      harness.call("verifySetupForClient_", "missing-client")
    ).toThrow("Client not found: missing-client");
  });
});
