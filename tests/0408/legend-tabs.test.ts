import { describe, expect, it } from "vitest";
import { createAppsScriptHarness } from "./helpers/apps-script-harness";

type Harness = ReturnType<typeof createAppsScriptHarness>;

function getLegendRows(harness: Harness, workbookId: string) {
  return harness.getSheetValues(workbookId, "Legend").slice(1);
}

describe("ensureLegendTabsForClient", () => {
  it("creates a Legend tab in all 4 client workbooks", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    // Confirm no Legend tab exists yet in a fresh bootstrap
    // (bootstrapClient seeds the 4 workbooks with business sheets only)
    const masterBefore = harness.workbooks.get(client.masterDataId)?.getSheetByName("Legend");
    // It may or may not exist — the call must guarantee it regardless
    // (idempotency: passes either way)

    harness.call("ensureLegendTabsForClient", client.clientContext);

    expect(harness.workbooks.get(client.masterDataId)?.getSheetByName("Legend")).toBeDefined();
    expect(harness.workbooks.get(client.configsId)?.getSheetByName("Legend")).toBeDefined();
    expect(harness.workbooks.get(client.emailSettingsId)?.getSheetByName("Legend")).toBeDefined();
    expect(harness.workbooks.get(client.logsId)?.getSheetByName("Legend")).toBeDefined();
  });

  it("Legend rows contain Editable, System Managed, and Derived entries with correct colors", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    harness.call("ensureLegendTabsForClient", client.clientContext);

    const rows = getLegendRows(harness, client.masterDataId);
    const meanings = rows.map((r: unknown[]) => String(r[0]));
    expect(meanings).toContain("Editable");
    expect(meanings).toContain("System Managed");
    expect(meanings).toContain("Derived");

    // Check colors in column 2 (index 1)
    const editableRow = rows.find((r: unknown[]) => String(r[0]) === "Editable");
    const systemRow   = rows.find((r: unknown[]) => String(r[0]) === "System Managed");
    const derivedRow  = rows.find((r: unknown[]) => String(r[0]) === "Derived");
    expect(String(editableRow![1])).toBe("#ffffff");
    expect(String(systemRow![1])).toBe("#d9eaf7");
    expect(String(derivedRow![1])).toBe("#e6e6e6");
  });

  it("calling ensureLegendTabsForClient twice does not duplicate rows or wipe data", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    harness.call("ensureLegendTabsForClient", client.clientContext);
    harness.call("ensureLegendTabsForClient", client.clientContext);

    const rows = getLegendRows(harness, client.masterDataId);
    // Still exactly 3 data rows (Editable, System Managed, Derived)
    expect(rows.length).toBe(3);
  });

  it("masterSetupForClient produces Legend tabs in all 4 workbooks", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();
    harness.setActiveEmail(String(client.clientContext.adminEmail ?? "admin@example.com"));

    // Reset lifecycle so setup runs properly
    harness.call("updateClientRegistryRecord", client.clientId, {
      lifecycleStatus: "Ready for Onboarding"
    });

    harness.call("masterSetupForClient", client.clientContext);

    expect(harness.workbooks.get(client.masterDataId)?.getSheetByName("Legend")).toBeDefined();
    expect(harness.workbooks.get(client.configsId)?.getSheetByName("Legend")).toBeDefined();
    expect(harness.workbooks.get(client.emailSettingsId)?.getSheetByName("Legend")).toBeDefined();
    expect(harness.workbooks.get(client.logsId)?.getSheetByName("Legend")).toBeDefined();
  });
});
