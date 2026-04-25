import { describe, expect, it } from "vitest";
import { createAppsScriptHarness } from "./helpers/apps-script-harness";

describe("Auto-share workbooks during onboarding", () => {
  it("shares Master Data as Viewer with admin email after masterSetupForClient", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient({
      adminEmail: "admin@test.com"
    });

    // Call shareClientWorkbooks_ directly with the client context
    harness.call("shareClientWorkbooks_", harness.call("getClientContext", client.clientId));

    // Master Data file should have admin as viewer
    const masterFile = harness.files.get(client.masterDataId);
    expect(masterFile).toBeDefined();
    expect(masterFile!.viewers).toContain("admin@test.com");
    expect(masterFile!.editors).not.toContain("admin@test.com");
  });

  it("shares Configs and Email Settings as Editor with admin email", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient({
      adminEmail: "admin@test.com"
    });

    harness.call("shareClientWorkbooks_", harness.call("getClientContext", client.clientId));

    // Configs should be shared as Editor
    const configsFile = harness.files.get(client.configsId);
    expect(configsFile).toBeDefined();
    expect(configsFile!.editors).toContain("admin@test.com");
    expect(configsFile!.viewers).not.toContain("admin@test.com");

    // Email Settings should be shared as Editor
    const emailFile = harness.files.get(client.emailSettingsId);
    expect(emailFile).toBeDefined();
    expect(emailFile!.editors).toContain("admin@test.com");
    expect(emailFile!.viewers).not.toContain("admin@test.com");
  });

  it("does NOT share Logs workbook", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient({
      adminEmail: "admin@test.com"
    });

    harness.call("shareClientWorkbooks_", harness.call("getClientContext", client.clientId));

    const logsFile = harness.files.get(client.logsId);
    expect(logsFile).toBeDefined();
    expect(logsFile!.viewers).toHaveLength(0);
    expect(logsFile!.editors).toHaveLength(0);
  });

  it("continues sharing other workbooks when one share fails", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient({
      adminEmail: "admin@test.com"
    });

    // Remove the Master Data file to simulate a DriveApp.getFileById failure
    harness.files.delete(client.masterDataId);

    // Should NOT throw — share failures are logged, not thrown
    expect(() =>
      harness.call("shareClientWorkbooks_", harness.call("getClientContext", client.clientId))
    ).not.toThrow();

    // Configs should still be shared despite Master Data share failing
    const configsFile = harness.files.get(client.configsId);
    expect(configsFile).toBeDefined();
    expect(configsFile!.editors).toContain("admin@test.com");

    // Email Settings should still be shared
    const emailFile = harness.files.get(client.emailSettingsId);
    expect(emailFile).toBeDefined();
    expect(emailFile!.editors).toContain("admin@test.com");
  });

  it("shares with all admin emails when backup admins exist", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient({
      adminEmail: "primary@test.com",
      backupAdminEmails: ["backup1@test.com", "backup2@test.com"]
    });

    harness.call("shareClientWorkbooks_", harness.call("getClientContext", client.clientId));

    const masterFile = harness.files.get(client.masterDataId);
    expect(masterFile).toBeDefined();
    // All admin emails should be added as viewers for Master Data
    expect(masterFile!.viewers).toContain("primary@test.com");
    expect(masterFile!.viewers).toContain("backup1@test.com");
    expect(masterFile!.viewers).toContain("backup2@test.com");
  });
});
