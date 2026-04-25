import { describe, expect, it } from "vitest";
import { createAppsScriptHarness } from "./helpers/apps-script-harness";

function appendReferrerWithToken(
  harness: ReturnType<typeof createAppsScriptHarness>,
  client: ReturnType<ReturnType<typeof createAppsScriptHarness>["bootstrapClient"]>,
  token: string,
  customerId = "CUST-001"
) {
  harness.workbooks.get(client.masterDataId)!.getSheetByName("Referrers")!.appendRow([
    customerId,
    "Ava",
    "Stone",
    "ava@example.com",
    "5551234567",
    "Standard Customers",
    "1 Main St",
    token,
    "SECURE-001",
    `https://referrals.example.com/?ref=${token}`,
    "https://drive.test/file/qr-001",
    true,
    true,
    false,
    "Active",
    0,
    0,
    0
  ]);
}

describe("Token Index rebuild trigger", () => {
  it("rebuildTokenIndexTrigger populates the Token Index sheet from referrers", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    // Add two referrers with tokens
    appendReferrerWithToken(harness, client, "TOKENALPHA", "CUST-001");
    appendReferrerWithToken(harness, client, "TOKENBETA", "CUST-002");

    // Set per-client property so the trigger handler discovers this client
    harness.setScriptProperty(`TRIGGER_CLIENT_ID_${client.clientId}`, client.clientId);

    // Token Index should only have the header row now
    const tokenIndexBefore = harness.getSheetValues(client.registryId, "Token Index");
    expect(tokenIndexBefore).toHaveLength(1); // header only

    // Run the trigger
    harness.call("rebuildTokenIndexTrigger");

    // Token Index should now contain both tokens
    const tokenIndexAfter = harness.getSheetValues(client.registryId, "Token Index");
    // Header + 2 token rows
    expect(tokenIndexAfter.length).toBeGreaterThanOrEqual(3);

    const tokenValues = tokenIndexAfter.slice(1).map((row: unknown[]) => String(row[0]));
    expect(tokenValues).toContain("TOKENALPHA");
    expect(tokenValues).toContain("TOKENBETA");

    // Each row should have the correct client ID and master data ID
    const alphaRow = tokenIndexAfter.find((row: unknown[]) => String(row[0]) === "TOKENALPHA");
    expect(alphaRow).toBeDefined();
    expect(String(alphaRow![1])).toBe(client.clientId);
    expect(String(alphaRow![2])).toBe(client.masterDataId);
  });

  it("installApprovedTriggers creates a rebuildTokenIndexTrigger", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    harness.call("installApprovedTriggers", client.clientContext);

    const triggerNames = harness.createdTriggers.map(
      (t: Record<string, unknown>) => (t as { handlerFunction: string }).handlerFunction
    );
    expect(triggerNames).toContain("rebuildTokenIndexTrigger");
  });

  it("rebuildTokenIndexTrigger is a no-op when no per-client property keys are set", () => {
    const harness = createAppsScriptHarness();
    harness.bootstrapClient();

    // Remove any trigger client id properties (both legacy global and per-client)
    harness.scriptProperties.delete("TRIGGER_CLIENT_ID");
    harness.scriptProperties.delete("TRIGGER_CLIENT_ID_client-0408");

    // Should not throw
    expect(() => harness.call("rebuildTokenIndexTrigger")).not.toThrow();

    // Token Index should still have only the header row
    const tokenIndex = harness.getSheetValues("registry-001", "Token Index");
    expect(tokenIndex).toHaveLength(1);
  });

  it("rebuildTokenIndexTrigger clears stale entries and repopulates from referrers", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    // Seed a stale token directly in the Token Index
    harness.workbooks.get(client.registryId)!.getSheetByName("Token Index")!.appendRow([
      "STALETOKEN",
      client.clientId,
      client.masterDataId
    ]);

    // Add only one real referrer
    appendReferrerWithToken(harness, client, "REALTOKEN");
    harness.setScriptProperty(`TRIGGER_CLIENT_ID_${client.clientId}`, client.clientId);

    harness.call("rebuildTokenIndexTrigger");

    const tokenIndex = harness.getSheetValues(client.registryId, "Token Index");
    const tokenValues = tokenIndex.slice(1).map((row: unknown[]) => String(row[0]));

    // STALETOKEN should be gone, only REALTOKEN should remain
    expect(tokenValues).toContain("REALTOKEN");
    expect(tokenValues).not.toContain("STALETOKEN");
  });
});
