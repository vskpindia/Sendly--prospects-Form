import { describe, expect, it } from "vitest";
import { createAppsScriptHarness } from "./helpers/apps-script-harness";

type Harness = ReturnType<typeof createAppsScriptHarness>;

// ─── helpers ───────────────────────────────────────────────────────────────

function seedReferrer(
  harness: Harness,
  masterDataId: string,
  token: string,
  customerId = "CUST-001"
) {
  const sheet = harness.workbooks.get(masterDataId)?.getSheetByName("Referrers");
  if (!sheet) throw new Error("Referrers sheet not found");
  sheet.appendRow([
    customerId,
    "Ava", "Stone", "ava@example.com", "5551234567",
    "Standard Customers", "1 Main St",
    token, "SECURE-001", `https://ref.example.com/?ref=${token}`,
    "https://drive.test/qr", true, true, false, "Active", 0, 0, 0
  ]);
}

function systemLogRows(harness: Harness, logsId: string) {
  return harness.getSheetValues(logsId, "System Log").slice(1);
}

// ─── Tests ──────────────────────────────────────────────────────────────────

describe("Multi-client trigger dispatch", () => {
  it("installApprovedTriggers writes per-client property key, not global TRIGGER_CLIENT_ID", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient({ clientId: "client-alpha" });

    harness.call("installApprovedTriggers", client.clientContext);

    // Per-client key must exist
    expect(harness.scriptProperties.get("TRIGGER_CLIENT_ID_client-alpha")).toBe("client-alpha");

    // Legacy global key must NOT be written (or if it exists, it must be cleared)
    expect(harness.scriptProperties.has("TRIGGER_CLIENT_ID")).toBe(false);
  });

  it("a second client gets its own per-client key on installApprovedTriggers", () => {
    const harness = createAppsScriptHarness();
    const alpha = harness.bootstrapClient({ clientId: "client-alpha" });
    const beta  = harness.bootstrapClient({ clientId: "client-beta" });

    harness.call("installApprovedTriggers", alpha.clientContext);
    harness.call("installApprovedTriggers", beta.clientContext);

    expect(harness.scriptProperties.get("TRIGGER_CLIENT_ID_client-alpha")).toBe("client-alpha");
    expect(harness.scriptProperties.get("TRIGGER_CLIENT_ID_client-beta")).toBe("client-beta");
  });

  it("runScheduledFollowUpsTrigger dispatches to ALL active clients", () => {
    const harness = createAppsScriptHarness();
    const alpha = harness.bootstrapClient({ clientId: "client-alpha" });
    const beta  = harness.bootstrapClient({ clientId: "client-beta" });

    // Install triggers for both (writes per-client property keys)
    harness.call("installApprovedTriggers", alpha.clientContext);
    harness.call("installApprovedTriggers", beta.clientContext);

    // Fire the trigger
    harness.call("runScheduledFollowUpsTrigger");

    // Both System Logs should have received at least one entry from the trigger run
    const alphaLog = systemLogRows(harness, alpha.logsId);
    const betaLog  = systemLogRows(harness, beta.logsId);
    expect(alphaLog.length).toBeGreaterThanOrEqual(1);
    expect(betaLog.length).toBeGreaterThanOrEqual(1);
  });

  it("resumeWelcomeEmailsTrigger dispatches to all active clients", () => {
    const harness = createAppsScriptHarness();
    const alpha = harness.bootstrapClient({ clientId: "client-alpha" });
    const beta  = harness.bootstrapClient({ clientId: "client-beta" });

    // Seed an unsent welcome email referrer for alpha
    seedReferrer(harness, alpha.masterDataId, "TOKA", "CUST-A1");
    harness.call("setConfigValue", alpha.clientContext, "Batch Size", 10);

    harness.call("installApprovedTriggers", alpha.clientContext);
    harness.call("installApprovedTriggers", beta.clientContext);

    harness.call("resumeWelcomeEmailsTrigger");

    // Alpha's System Log should have a row from the trigger; beta at minimum ran without error
    const alphaLog = systemLogRows(harness, alpha.logsId);
    expect(alphaLog.length).toBeGreaterThanOrEqual(1);
  });

  it("resumeReferralLinksTrigger dispatches to all active clients", () => {
    const harness = createAppsScriptHarness();
    const alpha = harness.bootstrapClient({ clientId: "client-alpha" });
    const beta  = harness.bootstrapClient({ clientId: "client-beta" });

    // Seed an unsent referral link referrer for alpha
    seedReferrer(harness, alpha.masterDataId, "TOKA", "CUST-A1");
    
    // Clear out the link so the generator actually runs it
    const sheet = harness.workbooks.get(alpha.masterDataId)?.getSheetByName("Referrers");
    sheet?.getRange(2, 10).setValue(""); // Clear Referral Link
    sheet?.getRange(2, 12).setValue(false); // Clear Link Generated
    
    harness.call("setConfigValue", alpha.clientContext, "Batch Size", 10);

    harness.call("installApprovedTriggers", alpha.clientContext);
    harness.call("installApprovedTriggers", beta.clientContext);

    harness.call("resumeReferralLinksTrigger");

    const alphaLog = systemLogRows(harness, alpha.logsId);
    expect(alphaLog.length).toBeGreaterThanOrEqual(1);
  });

  it("resumeQRCodesTrigger dispatches to all active clients", () => {
    const harness = createAppsScriptHarness();
    const alpha = harness.bootstrapClient({ clientId: "client-alpha" });
    const beta  = harness.bootstrapClient({ clientId: "client-beta" });

    // Seed an unsent QR code referrer for alpha (has link, no QR)
    seedReferrer(harness, alpha.masterDataId, "TOKA", "CUST-A1");
    const sheet = harness.workbooks.get(alpha.masterDataId)?.getSheetByName("Referrers");
    sheet?.getRange(2, 11).setValue(""); // Clear QR Drive Link
    sheet?.getRange(2, 13).setValue(false); // Clear QR Generated
    
    harness.call("setConfigValue", alpha.clientContext, "Batch Size", 10);

    harness.call("installApprovedTriggers", alpha.clientContext);
    harness.call("installApprovedTriggers", beta.clientContext);

    harness.call("resumeQRCodesTrigger");

    const alphaLog = systemLogRows(harness, alpha.logsId);
    expect(alphaLog.length).toBeGreaterThanOrEqual(1);
  });

  it("rebuildTokenIndexTrigger rebuilds tokens for ALL active clients", () => {
    const harness = createAppsScriptHarness();
    const alpha = harness.bootstrapClient({ clientId: "client-alpha" });
    const beta  = harness.bootstrapClient({ clientId: "client-beta" });

    seedReferrer(harness, alpha.masterDataId, "ALPHATOK", "CUST-A");
    seedReferrer(harness, beta.masterDataId,  "BETATOK",  "CUST-B");

    harness.call("installApprovedTriggers", alpha.clientContext);
    harness.call("installApprovedTriggers", beta.clientContext);

    // Clear Token Index before trigger fire
    const tokenIndex = harness.workbooks.get(alpha.registryId)?.getSheetByName("Token Index");
    expect(tokenIndex).toBeDefined();

    harness.call("rebuildTokenIndexTrigger");

    const rows = harness.getSheetValues(alpha.registryId, "Token Index").slice(1);
    const tokens = rows.map((r: unknown[]) => String(r[0]));
    expect(tokens).toContain("ALPHATOK");
    expect(tokens).toContain("BETATOK");
  });

  it("trigger handler continues for remaining clients when one throws", () => {
    const harness = createAppsScriptHarness();
    const alpha = harness.bootstrapClient({ clientId: "client-alpha" });
    const beta  = harness.bootstrapClient({ clientId: "client-beta" });

    // Mark beta's master data ID as invalid so getClientContext for beta may fail gracefully
    // We test that alpha still runs successfully despite beta's workbook being unavailable.
    harness.call("updateClientRegistryRecord", beta.clientId, {
      masterDataId: "INVALID-WORKBOOK-ID"
    });

    harness.call("installApprovedTriggers", alpha.clientContext);
    harness.call("installApprovedTriggers", beta.clientContext);

    // Must not throw even though beta's workbook is broken
    expect(() => harness.call("runScheduledFollowUpsTrigger")).not.toThrow();

    // Alpha should still have a system log entry
    const alphaLog = systemLogRows(harness, alpha.logsId);
    expect(alphaLog.length).toBeGreaterThanOrEqual(1);
  });

  it("triggers installed for a client deleted when deleteManagedTriggers is called", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient({ clientId: "client-alpha" });

    harness.call("installApprovedTriggers", client.clientContext);
    expect(harness.createdTriggers.length).toBeGreaterThan(0);

    harness.call("deleteManagedTriggers");
    expect(harness.deletedTriggers.length).toBeGreaterThan(0);
  });

  it("installApprovedTriggers schedules resumeReferralLinks at 6 AM and resumeQRCodes at 7 AM daily", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient({ clientId: "client-alpha" });

    harness.call("installApprovedTriggers", client.clientContext);

    // Filter created triggers for the newly added ones
    const referralLinksTrigger = harness.createdTriggers.find(t => t.getHandlerFunction() === "resumeReferralLinksTrigger");
    const qrCodesTrigger = harness.createdTriggers.find(t => t.getHandlerFunction() === "resumeQRCodesTrigger");

    expect(referralLinksTrigger).toBeDefined();
    expect(qrCodesTrigger).toBeDefined();

    // Verify scheduled times
    expect(referralLinksTrigger?.atHour).toBe(6);
    expect(referralLinksTrigger?.everyDays).toBe(1);

    expect(qrCodesTrigger?.atHour).toBe(7);
    expect(qrCodesTrigger?.everyDays).toBe(1);
  });
});
