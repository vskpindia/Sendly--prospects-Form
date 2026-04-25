import { describe, expect, it, vi } from "vitest";
import { createAppsScriptHarness } from "./helpers/apps-script-harness";

describe("0408 registry/runtime helpers", () => {
  it("manages registry records and validation helpers", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    expect(harness.call("getClientRegistryRecord", client.clientId)).toMatchObject({
      clientId: client.clientId,
      clientName: "Acme Realty",
      primaryFolderId: client.primaryFolderId
    });
    expect(harness.call("findClientByFolderId", client.primaryFolderId)).toMatchObject({
      clientId: client.clientId
    });
    expect(harness.call("getAllClientRegistryRecords")).toHaveLength(1);
    expect(harness.call("getAllowedFeatureFlags", client.clientId)).toEqual(["sms", "webhook"]);

    expect(
      harness.call("validateExecutionContext", {
        clientId: client.clientId,
        folderId: client.primaryFolderId,
        adminEmail: "owner@example.com",
        allowedStates: ["Active"]
      })
    ).toBe(true);
    expect(() => harness.call("validateFolderMatch", client.clientId, "wrong-folder")).toThrow(
      "Folder ID mismatch"
    );
    expect(() => harness.call("validateFeatureFlag", client.clientId, "portal")).toThrow(
      "Feature flag is not enabled"
    );
    expect(() => harness.call("validateAdminEmail", client.clientId, "bad@example.com")).toThrow(
      "Admin email is not allowlisted"
    );
    expect(() => harness.call("validateApprovedVersion", client.clientId, "wrong-version")).toThrow(
      "Library version mismatch"
    );

    harness.call("registerClient", {
      clientId: "client-002",
      clientName: "Beta Realty",
      primaryAdminEmail: "beta@example.com",
      backupAdminEmails: ["backup@example.com"],
      primaryFolderId: "folder-client-002",
      environment: "STAGE",
      lifecycleStatus: "Active",
      featureFlags: ["portal"],
      approvedLibraryVersion: "2026.04.08",
      intakeDomain: "beta.example.com",
      masterDataId: "master-client-002",
      configsId: "configs-client-002",
      emailSettingsId: "email-client-002",
      logsId: "logs-client-002",
      setupDate: "2026-04-08",
      lastActivity: "2026-04-08",
      notes: "seed"
    });
    expect(harness.call("getAllClientRegistryRecords")).toHaveLength(2);

    expect(
      harness.call("updateClientRegistryRecord", client.clientId, {
        clientName: "Acme Updated",
        featureFlags: ["sms", "portal"]
      })
    ).toBe(true);
    expect(harness.call("getClientRegistryRecord", client.clientId)).toMatchObject({
      clientName: "Acme Updated",
      featureFlags: ["sms", "portal"]
    });

    harness.call("logRegistryAudit", "update", "owner@example.com", client.clientId, "old", "new", "notes");
    const auditRows = harness.getSheetValues(client.registryId, "Audit Log");
    // registerClient now auto-writes a CLIENT_REGISTERED row in addition to the
    // manual logRegistryAudit call, so the full ordering is:
    //   [header, CLIENT_REGISTERED for client-002, manual "update"]
    expect(auditRows).toHaveLength(3);
    expect(auditRows[1][2]).toBe("CLIENT_REGISTERED");
    expect(auditRows[1][1]).toBe("client-002");
    expect(auditRows[2]).toMatchObject([
      expect.any(Date),
      client.clientId,
      "update",
      "owner@example.com",
      "old",
      "new",
      "notes"
    ]);

    expect(harness.call("parseSemicolonList_", "a; b ; c")).toEqual(["a", "b", "c"]);
    expect(harness.call("stringifySemicolonList_", ["a", "", "c"])).toBe("a; c");
    expect(harness.call("getActiveClientsFromRegistry")).toHaveLength(2);
    expect(harness.call("getActiveClientContexts")).toHaveLength(2);
  });

  it("exposes property helpers, utility helpers, and referrer validation", () => {
    const harness = createAppsScriptHarness();
    harness.bootstrapClient();

    harness.call("setScriptProperty", "CUSTOM_KEY", "custom-value");
    expect(harness.call("getScriptProperty", "CUSTOM_KEY")).toBe("custom-value");
    expect(harness.call("getRequiredProperty", "CUSTOM_KEY")).toBe("custom-value");

    harness.call("setScriptPropertiesMap", {
      EXTRA_ONE: "1",
      EXTRA_TWO: "2"
    });
    harness.call("setRuntimeIds", {
      CLIENT_ID: "client-001",
      MASTER_DATA_ID: "master-client-001"
    });
    expect(harness.scriptProperties.get("EXTRA_ONE")).toBe("1");
    expect(harness.scriptProperties.get("MASTER_DATA_ID")).toBe("master-client-001");

    expect(harness.call("generateUuid")).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4000-8000-[0-9a-f]{12}$/i
    );
    expect(harness.call("formatTimestamp", new Date("2026-04-08T09:10:11.000Z"))).toBe(
      "2026-04-08 09:10:11"
    );
    expect(harness.call("safeTrim", "  hello  ")).toBe("hello");

    expect(
      harness.call("validateReferrerRecord", {
        "Customer ID": "C-001",
        "First Name": "Ava",
        "Last Name": "Stone",
        "Email": "ava@example.com",
        "Phone": "(555) 123-4567",
        "Category": "Standard Customers"
      })
    ).toBe(true);
  });

  it("renders templates, dispatches email, and warns when quota is low", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();
    const brandSheet = harness.workbooks.get(client.emailSettingsId)!.getSheetByName("Brand Settings")!;

    brandSheet.getRange(2, 1).setValue("Acme Realty");

    const payload = harness.call("buildEmailPayload", client.clientContext, "welcome", {
      referrer_first_name: "Ava",
      referral_link: "https://ref.example.com/?ref=ABC123",
      qr_image_url: "https://drive.test/file/qr-001"
    });
    expect(payload.subject).toContain("Ava");
    expect(payload.htmlBody).toContain("Acme Realty");

    harness.call("dispatchEmail", "prospect@example.com", "Subject", "<p>Hello</p>");
    expect(harness.sentEmails).toContainEqual(
      expect.objectContaining({
        to: "prospect@example.com",
        subject: "Subject"
      })
    );

    harness.setMailQuota(40);
    expect(harness.call("checkGmailQuota_", client.clientContext)).toBe(true);
    harness.setMailQuota(0);
    expect(harness.call("checkGmailQuota_", client.clientContext)).toBe(false);

    const logs = harness.getSheetValues(client.logsId, "System Log");
    expect(logs).toEqual(
      expect.arrayContaining([
        expect.arrayContaining(["emailQuotaCheck", "Warning"]),
        expect.arrayContaining(["emailQuotaCheck", "Error"])
      ])
    );
  });

  it("uses the QR fallback path and logs trigger wrapper invocations", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    harness.setFetchImplementation((url) => {
      if (url.includes("qrserver")) {
        return {
          getHeaders() {
            return { "Content-Type": "text/html" };
          },
          getBlob() {
            return {
              setName(name: string) {
                return { name };
              }
            };
          }
        };
      }

      return {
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
      };
    });

    const qrUrl = harness.call(
      "generateQRCodeForReferrer",
      client.clientContext,
      "C-001",
      "https://example.com/?ref=TOK-001",
      "Standard Customers"
    );
    expect(qrUrl).toContain("https://drive.test/file/");

    harness.context.backupSystemLog = vi.fn();
    harness.context.runScheduledFollowUps = vi.fn();
    harness.context.sendWelcomeEmailsForClient = vi.fn();
    harness.setScriptProperty("TRIGGER_CLIENT_ID", client.clientId);

    harness.call("backupSystemLogTrigger");
    harness.call("runScheduledFollowUpsTrigger");
    harness.call("resumeWelcomeEmailsTrigger");

    expect(harness.context.backupSystemLog).toHaveBeenCalledTimes(1);
    expect(harness.context.runScheduledFollowUps).toHaveBeenCalledTimes(1);
    expect(harness.context.sendWelcomeEmailsForClient).toHaveBeenCalledTimes(1);
  });

  it("routes onboarding and cleanup UI wrappers through the global runtime", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    harness.context.onboardClient = vi.fn();
    harness.promptResponses.push(
      { button: "ok", responseText: "client-002" },
      { button: "ok", responseText: "Beta Realty" }
    );
    harness.call("showOnboardDialog");
    expect(harness.context.onboardClient).toHaveBeenCalledWith("client-002", "Beta Realty");

    harness.context.verifySetupForClient_ = vi.fn();
    harness.setScriptProperty("CLIENT_ID", client.clientId);
    harness.call("verifyCurrentClientSetup");
    expect(harness.context.verifySetupForClient_).toHaveBeenCalledWith(client.clientId);

    const keepTrigger = {
      handlerFunction: "keepAlive",
      getHandlerFunction() {
        return "keepAlive";
      }
    };
    harness.createdTriggers.push(keepTrigger as never);
    harness.call("installApprovedTriggers", client.clientContext);
    harness.call("deleteManagedTriggers");

    expect(harness.deletedTriggers.map((trigger) => trigger.getHandlerFunction())).toEqual(
      expect.arrayContaining([
        "resumeWelcomeEmailsTrigger",
        "backupSystemLogTrigger",
        "runScheduledFollowUpsTrigger"
      ])
    );
    expect(harness.deletedTriggers.map((trigger) => trigger.getHandlerFunction())).not.toContain(
      "keepAlive"
    );
  });
});
