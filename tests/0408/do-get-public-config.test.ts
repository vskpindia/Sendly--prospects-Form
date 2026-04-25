import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { createAppsScriptHarness } from "./helpers/apps-script-harness";

function invokeDoGet(
  harness: ReturnType<typeof createAppsScriptHarness>,
  parameters: Record<string, string>
) {
  const response = harness.call("doGet", { parameter: parameters }) as {
    getContent?: () => string;
    getMimeType?: () => string;
    content?: string;
  };

  const content =
    typeof response.getContent === "function"
      ? response.getContent()
      : String(response.content);
  const mimeType =
    typeof response.getMimeType === "function" ? response.getMimeType() : null;

  return {
    raw: response,
    mimeType,
    body: JSON.parse(content) as Record<string, unknown>
  };
}

const TEST_SECRET = "sendly-phase-c-test-secret";

function computeDoGetToken(clientId: string, secret: string): string {
  return createHmac("sha256", secret)
    .update("doget:" + clientId)
    .digest("hex");
}

describe("0408 doGet", () => {
  it("returns JSON with companyName and formIntroText for a valid client", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    harness.setScriptProperty("SENDLY_SIGNING_SECRET", TEST_SECRET);
    harness.setScriptProperty("ENVIRONMENT", "sandbox");

    // Populate Brand Settings with Company Name
    const emailSettingsWorkbook = harness.workbooks.get(client.emailSettingsId)!;
    const brandSheet = emailSettingsWorkbook.getSheetByName("Brand Settings")!;
    brandSheet.getRange(1, 1, 1, 2).setValues([["Company Name", "Logo URL"]]);
    brandSheet.getRange(2, 1, 1, 2).setValues([["Acme Roofing", "https://example.com/logo.png"]]);

    const token = computeDoGetToken(client.clientId, TEST_SECRET);
    const response = invokeDoGet(harness, { clientId: client.clientId, token });

    expect(response.mimeType).toBe("application/json");
    expect(response.body).toMatchObject({
      ok: true,
      companyName: "Acme Roofing"
    });
    expect(response.body).toHaveProperty("formIntroText");
  });

  it("returns an error for an unknown clientId", () => {
    const harness = createAppsScriptHarness();
    harness.bootstrapClient();

    harness.setScriptProperty("SENDLY_SIGNING_SECRET", TEST_SECRET);
    harness.setScriptProperty("ENVIRONMENT", "sandbox");

    const token = computeDoGetToken("NONEXISTENT", TEST_SECRET);
    const response = invokeDoGet(harness, { clientId: "NONEXISTENT", token });

    expect(response.mimeType).toBe("application/json");
    expect(response.body).toMatchObject({
      ok: false,
      error: expect.any(String)
    });
  });

  it("returns an error when clientId is missing", () => {
    const harness = createAppsScriptHarness();
    harness.bootstrapClient();

    const response = invokeDoGet(harness, {});

    expect(response.mimeType).toBe("application/json");
    expect(response.body).toMatchObject({
      ok: false,
      code: "unauthorized"
    });
  });

  it("rejects requests with an invalid token", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    harness.setScriptProperty("SENDLY_SIGNING_SECRET", TEST_SECRET);
    harness.setScriptProperty("ENVIRONMENT", "sandbox");

    const response = invokeDoGet(harness, { clientId: client.clientId, token: "bad-token" });

    expect(response.mimeType).toBe("application/json");
    expect(response.body).toMatchObject({
      ok: false,
      code: "unauthorized"
    });
  });
});
