import { describe, expect, it } from "vitest";
import { createAppsScriptHarness } from "./helpers/apps-script-harness";

type Harness = ReturnType<typeof createAppsScriptHarness>;

// logRegistryAudit writes columns:
//   [Timestamp, Client ID, Event Type, Admin Email, Old Value, New Value, Notes]
const EVENT_TYPE_COL = 2;
const ADMIN_EMAIL_COL = 3;
const OLD_VALUE_COL = 4;
const NEW_VALUE_COL = 5;

function auditRowsFor(
  harness: Harness,
  registryId: string,
  eventType: string
): unknown[][] {
  const rows = harness.getSheetValues(registryId, "Audit Log").slice(1);
  return rows.filter((row) => row[EVENT_TYPE_COL] === eventType);
}

describe("Registry Audit Log wire-ups", () => {
  it("registerClient writes a CLIENT_REGISTERED audit row", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();
    harness.setActiveEmail("owner@example.com");

    harness.call("registerClient", {
      clientId: "new-client-001",
      clientName: "Brand New",
      primaryAdminEmail: "new-admin@example.com",
      primaryFolderId: "folder-new-client-001",
      environment: "DEV",
      lifecycleStatus: "Draft",
      approvedLibraryVersion: "2026.04.08"
    });

    const rows = auditRowsFor(harness, client.registryId, "CLIENT_REGISTERED");
    expect(rows).toHaveLength(1);
    expect(rows[0][1]).toBe("new-client-001");
    expect(rows[0][NEW_VALUE_COL]).toBe("Draft");
  });

  it("updateClientRegistryRecord emits LIFECYCLE_CHANGE when lifecycle differs", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();
    harness.setActiveEmail("owner@example.com");

    harness.call("updateClientRegistryRecord", client.clientId, {
      lifecycleStatus: "Paused"
    });

    const rows = auditRowsFor(harness, client.registryId, "LIFECYCLE_CHANGE");
    expect(rows).toHaveLength(1);
    expect(rows[0][1]).toBe(client.clientId);
    expect(rows[0][OLD_VALUE_COL]).toBe("Active");
    expect(rows[0][NEW_VALUE_COL]).toBe("Paused");
  });

  it("updateClientRegistryRecord skips audit when lifecycle is unchanged", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();
    harness.setActiveEmail("owner@example.com");

    harness.call("updateClientRegistryRecord", client.clientId, {
      notes: "just a note update"
    });

    expect(auditRowsFor(harness, client.registryId, "LIFECYCLE_CHANGE")).toHaveLength(0);
  });

  it("masterSetupForClient emits SETUP_COMPLETE and ends up Active", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();
    harness.setActiveEmail(String(client.clientContext.adminEmail || "owner@example.com"));

    // Simulate pre-onboarding state so the transition to Active is meaningful.
    harness.call("updateClientRegistryRecord", client.clientId, {
      lifecycleStatus: "Ready for Onboarding"
    });

    harness.call("masterSetupForClient", client.clientContext);

    const setupRows = auditRowsFor(harness, client.registryId, "SETUP_COMPLETE");
    expect(setupRows.length).toBeGreaterThanOrEqual(1);

    const record = harness.call("getClientRegistryRecord", client.clientId) as {
      lifecycleStatus: string;
    };
    expect(record.lifecycleStatus).toBe("Active");

    // A LIFECYCLE_CHANGE to Active should also have been emitted via updateClientRegistryRecord.
    const lifecycleRows = auditRowsFor(harness, client.registryId, "LIFECYCLE_CHANGE").filter(
      (row) => row[NEW_VALUE_COL] === "Active"
    );
    expect(lifecycleRows.length).toBeGreaterThanOrEqual(1);
  });

  it("dispatchMenuAction success emits MENU_ACTION audit", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();
    harness.setScriptProperty("CLIENT_ID", client.clientId);
    harness.setActiveEmail("owner@example.com");

    harness.call("dispatchMenuAction", "refreshDashboard");

    const rows = auditRowsFor(harness, client.registryId, "MENU_ACTION");
    expect(rows.length).toBeGreaterThanOrEqual(1);
    expect(rows[rows.length - 1][ADMIN_EMAIL_COL]).toBe("owner@example.com");
    expect(rows[rows.length - 1][NEW_VALUE_COL]).toBe("refreshDashboard");
  });

  it("dispatchMenuAction access-denied emits ACCESS_DENIED audit", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();
    harness.setScriptProperty("CLIENT_ID", client.clientId);
    harness.setActiveEmail("stranger@example.com");

    harness.call("dispatchMenuAction", "refreshDashboard");

    const rows = auditRowsFor(harness, client.registryId, "ACCESS_DENIED");
    expect(rows.length).toBeGreaterThanOrEqual(1);
    expect(rows[rows.length - 1][ADMIN_EMAIL_COL]).toBe("stranger@example.com");
    expect(rows[rows.length - 1][NEW_VALUE_COL]).toBe("refreshDashboard");
  });

  it("installApprovedTriggers emits TRIGGERS_INSTALLED audit", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();
    harness.setActiveEmail("owner@example.com");

    harness.call("installApprovedTriggers", client.clientContext);

    const rows = auditRowsFor(harness, client.registryId, "TRIGGERS_INSTALLED");
    expect(rows.length).toBeGreaterThanOrEqual(1);
    expect(rows[rows.length - 1][1]).toBe(client.clientId);
  });
});
