import { beforeEach, describe, expect, it } from "vitest";
import { createAppsScriptHarness } from "./helpers/apps-script-harness";

function seedProspectsSheet(harness: ReturnType<typeof createAppsScriptHarness>) {
  const client = harness.bootstrapClient();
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
    new Date(),
    "TOK-001",
    "INT-001",
    "REF-001",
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

describe("0408 sheet/config/context helpers", () => {
  let harness: ReturnType<typeof createAppsScriptHarness>;

  beforeEach(() => {
    harness = createAppsScriptHarness();
  });

  it("maps sheet headers and rows by column order", () => {
    const client = seedProspectsSheet(harness);
    const workbook = harness.workbooks.get(client.masterDataId)!;
    const sheet = workbook.getSheetByName("Prospects")!;
    const headers = harness.call<Record<string, number>>("getHeaderMap", sheet);

    expect(headers["Submission ID"]).toBe(1);
    expect(headers["Prospect Email"]).toBe(10);

    expect(harness.call("findRowByKey", sheet, "Submission ID", "SUB-001")).toBe(2);
    expect(harness.call("findRowByKey", sheet, "Submission ID", "missing")).toBe(-1);

    expect(harness.call("mapRowToObjectByColumnOrder", headers, sheet.getRange(2, 1, 1, 23).getValues()[0])).toMatchObject({
      "Submission ID": "SUB-001",
      "Prospect Email": "ava@example.com",
      "Property Address": "1 Main St"
    });
  });

  it("finds all matching rows by key in scan order", () => {
    const client = seedProspectsSheet(harness);
    const workbook = harness.workbooks.get(client.masterDataId)!;
    const sheet = workbook.getSheetByName("Prospects")!;

    sheet.appendRow([
      "SUB-002",
      new Date(),
      "TOK-002",
      "INT-002",
      "REF-002",
      "Mia",
      "Stone",
      "Ava",
      "Stone",
      "ava@example.com",
      "+1 555 999 9999",
      "2 Main St",
      "Need a second quote",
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

    expect(harness.call("findRowByKey", sheet, "Prospect Email", "ava@example.com")).toBe(2);
    expect(harness.call("findAllRowsByKey", sheet, "Prospect Email", "ava@example.com")).toEqual([2, 3]);
    expect(harness.call("findAllRowsByKey", sheet, "Prospect Email", "missing@example.com")).toEqual([]);
  });

  it("resolves workbook, client, and runtime property helpers", () => {
    const client = harness.bootstrapClient();

    expect(harness.call("getWorkbookByRole", client.clientContext, "MASTER_DATA").getName()).toBe(
      "Sendly - Master Data"
    );
    expect(harness.call("getClientContext", client.clientId)).toMatchObject({
      clientId: client.clientId,
      clientName: "Acme Realty",
      masterDataId: client.masterDataId,
      configsId: client.configsId,
      emailSettingsId: client.emailSettingsId,
      logsId: client.logsId
    });

    expect(() => harness.call("requireClientContext", {})).toThrow("Missing clientContext.clientId");
    expect(() =>
      harness.call("requireWorkbookIds", {
        clientId: "client-001",
        clientName: "Acme Realty",
        primaryFolderId: "folder-client-001"
      })
    ).toThrow("Missing masterDataId for client: client-001");

    harness.setScriptProperty("CLIENT_ID", "client-001");
    harness.setScriptProperty("PRIMARY_FOLDER_ID", "folder-client-001");
    harness.setScriptProperty("MASTER_DATA_ID", "master-client-001");
    harness.setScriptProperty("CONFIGS_ID", "configs-client-001");
    harness.setScriptProperty("EMAIL_SETTINGS_ID", "email-client-001");
    harness.setScriptProperty("LOGS_ID", "logs-client-001");

    harness.call("clearClientRuntimeProperties");
    expect(harness.scriptProperties.get("CLIENT_ID")).toBeUndefined();
    expect(harness.scriptProperties.get("MASTER_REGISTRY_ID")).toBe("registry-001");
    expect(harness.scriptProperties.get("ONBOARDING_ROOT_FOLDER_ID")).toBe("folder-onboarding-root");
  });

  it("reads and writes config values by header name", () => {
    const client = harness.bootstrapClient();

    expect(harness.call("getConfigValue", client.clientContext, "Token Length")).toBe(12);
    harness.call("setConfigValue", client.clientContext, "Token Length", 15);
    expect(harness.call("getConfigValue", client.clientContext, "Token Length")).toBe(15);
  });

  it("sanitizes submission inputs and validation helpers", () => {
    const payload = {
      "Prospect First Name": "=HYPERLINK(\"x\")",
      "Prospect Last Name": " Stone ",
      "Prospect Email": "ava@example.com",
      "Prospect Phone": "(555) 123-4567",
      "Property Address": "1 Main St",
      Notes: 123
    };

    expect(harness.call("sanitizeSubmission", payload)).toMatchObject({
      "Prospect First Name": "'=HYPERLINK(\"x\")",
      "Prospect Last Name": "Stone",
      Notes: 123
    });

    expect(() =>
      harness.call("validateProspectSubmission", {
        "Prospect First Name": "Ava",
        "Prospect Last Name": "",
        "Prospect Email": "ava@example.com",
        "Prospect Phone": "(555) 123-4567",
        "Property Address": "1 Main St"
      })
    ).toThrow("Missing required field: Prospect Last Name");

    expect(() =>
      harness.call("validateEmailAddress", "not-an-email")
    ).toThrow("Invalid email: not-an-email");

    expect(() => harness.call("validatePhoneNumber", "123")).toThrow("Invalid phone: 123");
  });

  it("tracks duplicates and throttle windows using the live prospects sheet", () => {
    const client = seedProspectsSheet(harness);
    const payload = {
      "Prospect Email": "ava@example.com",
      "Prospect Phone": "+1 555 123 4567",
      "Property Address": "1 Main St"
    };

    expect(harness.call("checkDuplicateProspectForClient", client.clientContext, payload)).toBe("Hard Duplicate");
    expect(
      harness.call("checkDuplicateProspectForClient", client.clientContext, {
        "Prospect Email": "new@example.com",
        "Prospect Phone": "+1 555 123 4567",
        "Property Address": "1 Main St"
      })
    ).toBe("Hard Duplicate");
    expect(
      harness.call("checkDuplicateProspectForClient", client.clientContext, {
        "Prospect Email": "new@example.com",
        "Prospect Phone": "+1 555 222 2222",
        "Property Address": "1 Main St"
      })
    ).toBe("Soft Flag");

    expect(harness.call("checkThrottleWindowForClient", client.clientContext, "ava@example.com")).toBe(false);
    expect(harness.call("checkThrottleWindowForClient", client.clientContext, "other@example.com")).toBe(true);
  });

  it("exposes the current workspace-name sanitization bug", () => {
    const harnessWithSetup = createAppsScriptHarness({ autoLoad: true });

    expect(harnessWithSetup.call("sanitizeWorkspaceName_", "A/B   Realty <>")).toBe("A B Realty");
  });

  it("exposes the current summary metric bug for active links", () => {
    const client = harness.bootstrapClient();
    const refWorkbook = harness.workbooks.get(client.masterDataId)!;
    const refSheet = refWorkbook.getSheetByName("Referrers")!;

    refSheet.appendRow([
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
      true,
      "Active",
      0,
      0,
      0
    ]);

    expect(harness.call("calculateSummaryMetrics", client.clientContext)).toMatchObject({
      totalReferrers: 1,
      activeLinks: 1,
      totalProspects: 0
    });
  });
});
