import { describe, expect, it } from "vitest";
import { createAppsScriptHarness } from "./helpers/apps-script-harness";

type Harness = ReturnType<typeof createAppsScriptHarness>;

function appendReferrerRow(harness: Harness, workbookId: string, values: unknown[]) {
  const sheet = harness.workbooks.get(workbookId)?.getSheetByName("Referrers");
  if (!sheet) throw new Error("Referrers sheet not found");
  sheet.appendRow(values);
}

function seedThreeNewReferrers(harness: Harness, masterDataId: string) {
  for (let i = 1; i <= 3; i += 1) {
    appendReferrerRow(harness, masterDataId, [
      `CUST-${i}`,
      `First${i}`,
      `Last${i}`,
      `user${i}@example.com`,
      `555000000${i}`,
      "Standard Customers",
      `${i} Main St`,
      "",
      "",
      "",
      "",
      false,
      false,
      false,
      "",
      0,
      0,
      0
    ]);
  }
}

function getLatestJobStatus(harness: Harness, logsId: string) {
  const rows = harness.getSheetValues(logsId, "Job Status");
  return rows[rows.length - 1];
}

describe("batch timeout writes Partial status to Job Status", () => {
  it("generateReferralLinksForClient records Partial when budget is exhausted", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();
    harness.setScriptProperty("BATCH_TIME_BUDGET_MS", "-1");
    harness.call("setConfigValue", client.clientContext, "Base URL", "https://ref.example.com");
    harness.call("setConfigValue", client.clientContext, "Batch Size", 10);

    seedThreeNewReferrers(harness, client.masterDataId);

    harness.call("generateReferralLinksForClient", client.clientContext);

    const row = getLatestJobStatus(harness, client.logsId);
    // Columns: Job ID, Job Type, Status, Total, Processed, Skipped, Errors, Started, Updated, Notes
    expect(row[1]).toBe("Generate Referral Links");
    expect(row[2]).toBe("Partial");
    expect(String(row[9])).toMatch(/Partial — timed out at row/);
  });

  it("generateQRCodesForClient records Partial when budget is exhausted", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();
    harness.setScriptProperty("BATCH_TIME_BUDGET_MS", "-1");
    harness.call("setConfigValue", client.clientContext, "Batch Size", 10);

    // Rows must have referral links set and no QR yet so QR logic would attempt them.
    for (let i = 1; i <= 2; i += 1) {
      appendReferrerRow(harness, client.masterDataId, [
        `CUST-Q${i}`,
        `First${i}`,
        `Last${i}`,
        `qr${i}@example.com`,
        `555000000${i}`,
        "Standard Customers",
        `${i} QR St`,
        `TOKQ${i}`,
        `secure-q${i}`,
        `https://ref.example.com/?ref=TOKQ${i}`,
        "",
        true,
        false,
        false,
        "Invited",
        0,
        0,
        0
      ]);
    }

    harness.call("generateQRCodesForClient", client.clientContext);

    const row = getLatestJobStatus(harness, client.logsId);
    expect(row[1]).toBe("Generate QR Codes");
    expect(row[2]).toBe("Partial");
    expect(String(row[9])).toMatch(/Partial — timed out at row/);
  });

  it("sendWelcomeEmailsForClient records Partial when budget is exhausted", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();
    harness.setScriptProperty("BATCH_TIME_BUDGET_MS", "-1");

    for (let i = 1; i <= 2; i += 1) {
      appendReferrerRow(harness, client.masterDataId, [
        `CUST-E${i}`,
        `First${i}`,
        `Last${i}`,
        `email${i}@example.com`,
        `555000000${i}`,
        "Standard Customers",
        `${i} Email St`,
        `TOKE${i}`,
        `secure-e${i}`,
        `https://ref.example.com/?ref=TOKE${i}`,
        "https://drive.test/file/qr-e${i}",
        true,
        true,
        false,
        "Invited",
        0,
        0,
        0
      ]);
    }

    harness.call("sendWelcomeEmailsForClient", client.clientContext);

    const row = getLatestJobStatus(harness, client.logsId);
    expect(row[1]).toBe("Send Welcome Emails");
    expect(row[2]).toBe("Partial");
    expect(String(row[9])).toMatch(/Partial — timed out at row/);
  });

  it("refreshDashboardForClient records Partial when budget is exhausted", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();
    harness.setScriptProperty("BATCH_TIME_BUDGET_MS", "-1");

    // Add a single referrer row so the loop has something to iterate over
    seedThreeNewReferrers(harness, client.masterDataId);

    harness.call("refreshDashboardForClient", client.clientContext);

    const row = getLatestJobStatus(harness, client.logsId);
    expect(row[1]).toBe("Refresh Dashboard");
    expect(row[2]).toBe("Partial");
    expect(String(row[9])).toMatch(/Partial — timed out at row/);
  });
});
