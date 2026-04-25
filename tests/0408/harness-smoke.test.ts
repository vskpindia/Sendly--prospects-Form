import { describe, expect, it } from "vitest";
import { createAppsScriptHarness } from "./helpers/apps-script-harness";

describe("0408 harness smoke", () => {
  it("loads Apps Script globals and runs simple pure helpers", () => {
    const harness = createAppsScriptHarness();

    expect(harness.call("sanitizeInput", "=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(typeof harness.getEvents).toBe("function");
    expect(typeof harness.clearEvents).toBe("function");
    expect(typeof harness.getWorkbookSnapshot).toBe("function");
    expect(harness.call("buildSmsSchemaPlaceholder")).toEqual({
      provider: "",
      fromNumber: "",
      welcomeTemplate: "",
      followUp1Template: "",
      followUp2Template: ""
    });
  });

  it("bootstraps a seeded client workspace", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    const headers = harness.getSheetValues(client.masterDataId, "Prospects")[0];
    expect(headers).toEqual(
      expect.arrayContaining([
        "Submission ID",
        "Timestamp",
        "Prospect Email",
        "Confirmation Email Sent"
      ])
    );
    expect(client.clientContext).toMatchObject({
      clientId: "client-001",
      clientName: "Acme Realty",
      masterDataId: client.masterDataId
    });
  });

  it("bootstraps a registry workbook with the Token Index cache sheet", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();
    const registryWorkbook = harness.workbooks.get(client.registryId)!;
    const tokenIndexSheet = registryWorkbook.getSheetByName("Token Index");

    expect(tokenIndexSheet).not.toBeNull();
    expect(harness.getSheetValues(client.registryId, "Token Index")[0]).toEqual([
      "Friendly Referral Token",
      "Client ID",
      "Master Data ID"
    ]);
  });
});
