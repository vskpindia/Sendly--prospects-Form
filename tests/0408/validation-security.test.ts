import { beforeEach, describe, expect, it } from "vitest";
import { createAppsScriptHarness } from "./helpers/apps-script-harness";

function createHarness() {
  const harness = createAppsScriptHarness();
  const client = harness.bootstrapClient();
  return { harness, client };
}

function getSheetRows(harness: ReturnType<typeof createAppsScriptHarness>, workbookId: string, sheetName: string) {
  return harness.getSheetValues(workbookId, sheetName);
}

describe("0408 validation and security helpers", () => {
  let harness: ReturnType<typeof createAppsScriptHarness>;
  let client: ReturnType<typeof createHarness>["client"];

  beforeEach(() => {
    const setup = createHarness();
    harness = setup.harness;
    client = setup.client;
  });

  it("validates required fields and field formats", () => {
    expect(
      harness.call(
        "validateRequiredFields",
        { a: "x", b: "y" },
        ["a", "b"]
      )
    ).toBe(true);

    expect(() =>
      harness.call(
        "validateRequiredFields",
        { a: "x" },
        ["a", "b"]
      )
    ).toThrow("Missing required field: b");

    expect(harness.call("validateEmailAddress", "ava@example.com")).toBe(true);
    expect(() => harness.call("validateEmailAddress", "ava-at-example.com")).toThrow(
      "Invalid email"
    );

    expect(harness.call("validatePhoneNumber", "(555) 123-4567")).toBe(true);
    expect(() => harness.call("validatePhoneNumber", "555-12")).toThrow("Invalid phone");
  });

  it("sanitizes string payload fields and preserves non-string values", () => {
    const result = harness.call("sanitizeSubmission", {
      name: "=SUM(A1:A2)",
      note: "@mention",
      count: 12,
      active: true,
      nested: { keep: "as-is" }
    });

    expect(result).toEqual({
      name: "'=SUM(A1:A2)",
      note: "'@mention",
      count: 12,
      active: true,
      nested: { keep: "as-is" }
    });
  });

  it("classifies duplicate prospects by email, phone, and address", () => {
    const prospectsSheet = harness.workbooks.get(client.masterDataId)!.getSheetByName("Prospects")!;
    prospectsSheet.appendRow([
      "SUB-0001",
      new Date("2026-04-01T00:00:00.000Z"),
      "",
      "",
      "",
      "",
      "",
      "Ava",
      "Stone",
      "ava@example.com",
      "5551234567",
      "1 Main St",
      "Seed",
      "Submitted",
      false,
      false,
      false,
      false,
      "None",
      false,
      false,
      "Clean",
      ""
    ]);

    expect(
      harness.call("checkDuplicateProspectForClient", client.clientContext, {
        "Prospect Email": "ava@example.com",
        "Prospect Phone": "5551234567",
        "Property Address": "1 Main St"
      })
    ).toBe("Hard Duplicate");

    expect(
      harness.call("checkDuplicateProspectForClient", client.clientContext, {
        "Prospect Email": "new@example.com",
        "Prospect Phone": "5551234567",
        "Property Address": "2 Main St"
      })
    ).toBe("Hard Duplicate");

    expect(
      harness.call("checkDuplicateProspectForClient", client.clientContext, {
        "Prospect Email": "new@example.com",
        "Prospect Phone": "2223334444",
        "Property Address": "1 Main St"
      })
    ).toBe("Soft Flag");

    expect(
      harness.call("checkDuplicateProspectForClient", client.clientContext, {
        "Prospect Email": "new@example.com",
        "Prospect Phone": "2223334444",
        "Property Address": "3 Main St"
      })
    ).toBe("Clean");
  });

  it("enforces the throttle window when a matching email was written recently", () => {
    const prospectsSheet = harness.workbooks.get(client.masterDataId)!.getSheetByName("Prospects")!;
    prospectsSheet.appendRow([
      "SUB-THROTTLE",
      new Date(),
      "",
      "",
      "",
      "",
      "",
      "Ava",
      "Stone",
      "throttle@example.com",
      "5551234567",
      "1 Main St",
      "Seed",
      "Submitted",
      false,
      false,
      false,
      false,
      "None",
      false,
      false,
      "Clean",
      ""
    ]);

    expect(
      harness.call("checkThrottleWindowForClient", client.clientContext, "throttle@example.com")
    ).toBe(false);
    expect(
      harness.call("checkThrottleWindowForClient", client.clientContext, "old@example.com")
    ).toBe(true);
  });

  it("logs invalid token attempts to the errors sheet", () => {
    expect(() =>
      harness.call("rejectInvalidTokenAttempt", client.clientContext, "=BADTOKEN")
    ).toThrow("Invalid referral token");

    const errorRows = getSheetRows(harness, client.logsId, "Errors");
    expect(errorRows).toHaveLength(2);
    expect(errorRows[1]).toMatchObject([
      expect.any(Date),
      "Security",
      "",
      "",
      "Invalid referral token attempt",
      "'=BADTOKEN"
    ]);
  });
});
