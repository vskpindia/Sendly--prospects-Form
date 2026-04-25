import { describe, expect, it } from "vitest";
import { createAppsScriptHarness } from "./helpers/apps-script-harness";

function appendReferrerRow(
  harness: ReturnType<typeof createAppsScriptHarness>,
  workbookId: string,
  values: unknown[]
) {
  const sheet = harness.workbooks.get(workbookId)?.getSheetByName("Referrers");
  if (!sheet) {
    throw new Error("Referrers sheet not found");
  }
  sheet.appendRow(values);
}

describe("0408 referral services", () => {
  it("generates friendly tokens using the configured length and allowed charset", () => {
    const harness = createAppsScriptHarness();
    const { clientContext } = harness.bootstrapClient();

    harness.call("setConfigValue", clientContext, "Token Length", 6);

    const token = harness.call<string>("generateFriendlyReferralToken", clientContext);

    expect(token).toHaveLength(6);
    expect(token).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]+$/);
  });

  it("builds a referral URL without duplicating a trailing slash", () => {
    const harness = createAppsScriptHarness();
    const { clientContext } = harness.bootstrapClient();

    harness.call("setConfigValue", clientContext, "Base URL", "https://ref.example.com/");

    expect(harness.call("buildReferralUrl", clientContext, "ABC123")).toBe(
      "https://ref.example.com/?ref=ABC123"
    );
  });

  it("detects whether a referral token already exists for the client", () => {
    const harness = createAppsScriptHarness();
    const { clientContext, masterDataId } = harness.bootstrapClient();

    appendReferrerRow(harness, masterDataId, [
      "CUST-1",
      "Ava",
      "Stone",
      "ava@example.com",
      "5551112222",
      "Standard Customers",
      "1 Main St",
      "TOKEN-123",
      "secure-1",
      "https://ref.example.com/?ref=TOKEN-123",
      "",
      true,
      false,
      false,
      "",
      0,
      0,
      0
    ]);

    expect(harness.call("tokenExistsForClient", clientContext, "TOKEN-123")).toBe(true);
    expect(harness.call("tokenExistsForClient", clientContext, "TOKEN-999")).toBe(false);
  });

  it("generates referral links, secure ids, and job tracking for rows missing links", () => {
    const harness = createAppsScriptHarness();
    const { clientContext, masterDataId, logsId } = harness.bootstrapClient();

    harness.call("setConfigValue", clientContext, "Base URL", "https://ref.example.com");
    harness.call("setConfigValue", clientContext, "Batch Size", 10);

    appendReferrerRow(harness, masterDataId, [
      "CUST-1",
      "Ava",
      "Stone",
      "ava@example.com",
      "5551112222",
      "Standard Customers",
      "1 Main St",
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
    appendReferrerRow(harness, masterDataId, [
      "CUST-2",
      "Milo",
      "Banks",
      "milo@example.com",
      "5553334444",
      "Strategic Partners",
      "2 Main St",
      "EXISTING",
      "secure-existing",
      "https://ref.example.com/?ref=EXISTING",
      "",
      true,
      false,
      false,
      "",
      0,
      0,
      0
    ]);

    const result = harness.call<{ processed: number; skipped: number }>(
      "generateReferralLinksForClient",
      clientContext
    );

    expect(result).toEqual({ processed: 1, skipped: 1 });

    const referrers = harness.getSheetValues(masterDataId, "Referrers");
    const generatedRow = referrers[1];
    expect(generatedRow[7]).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]+$/);
    expect(generatedRow[8]).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4000-8000-[0-9a-f]{12}$/i
    );
    expect(generatedRow[9]).toBe(`https://ref.example.com/?ref=${generatedRow[7]}`);
    expect(generatedRow[11]).toBe(true);
    expect(generatedRow[14]).toBe("Invited");

    const existingRow = referrers[2];
    expect(existingRow[7]).toBe("EXISTING");
    expect(existingRow[9]).toBe("https://ref.example.com/?ref=EXISTING");

    const jobs = harness.getSheetValues(logsId, "Job Status");
    expect(jobs).toHaveLength(2);
    expect(jobs[1][1]).toBe("Generate Referral Links");
    expect(jobs[1][2]).toBe("Complete");
  });

  it("writes token index rows inline for every newly generated referral token", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    harness.call("setConfigValue", client.clientContext, "Base URL", "https://ref.example.com");
    harness.call("setConfigValue", client.clientContext, "Batch Size", 10);
    harness.setUuidSequence([
      "00000001-aaaa-bbbb-cccc-000000000001",
      "ffffffff-aaaa-bbbb-cccc-000000000002",
      "00000003-aaaa-bbbb-cccc-000000000003",
      "eeeeeeee-aaaa-bbbb-cccc-000000000004"
    ]);

    appendReferrerRow(harness, client.masterDataId, [
      "CUST-1",
      "Ava",
      "Stone",
      "ava@example.com",
      "5551112222",
      "Standard Customers",
      "1 Main St",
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
    appendReferrerRow(harness, client.masterDataId, [
      "CUST-2",
      "Milo",
      "Banks",
      "milo@example.com",
      "5553334444",
      "Strategic Partners",
      "2 Main St",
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

    harness.call("generateReferralLinksForClient", client.clientContext);

    const tokenIndex = harness.getSheetValues(client.registryId, "Token Index");
    expect(tokenIndex).toHaveLength(3);
    expect(tokenIndex.slice(1)).toEqual([
      [expect.any(String), client.clientId, client.masterDataId],
      [expect.any(String), client.clientId, client.masterDataId]
    ]);
  });

  it("rebuilds the token index on a valid-format cache miss and resolves the client context", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    appendReferrerRow(harness, client.masterDataId, [
      "CUST-1",
      "Ava",
      "Stone",
      "ava@example.com",
      "5551112222",
      "Standard Customers",
      "1 Main St",
      "VALIDTOK1",
      "secure-1",
      "https://ref.example.com/?ref=VALIDTOK1",
      "",
      true,
      false,
      false,
      "Invited",
      0,
      0,
      0
    ]);

    const resolved = harness.call("resolveClientContextByReferralToken", "VALIDTOK1");

    expect(resolved).toMatchObject({
      clientId: client.clientId,
      masterDataId: client.masterDataId
    });
    expect(harness.getSheetValues(client.registryId, "Token Index")).toEqual([
      ["Friendly Referral Token", "Client ID", "Master Data ID"],
      ["VALIDTOK1", client.clientId, client.masterDataId]
    ]);
  });

  it("negative-caches obvious garbage tokens without rebuilding the token index", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    const resolved = harness.call("resolveClientContextByReferralToken", "not-a-token!!!");

    expect(resolved).toBeNull();
    expect(harness.getSheetValues(client.registryId, "Token Index")).toEqual([
      ["Friendly Referral Token", "Client ID", "Master Data ID"]
    ]);
  });
});
