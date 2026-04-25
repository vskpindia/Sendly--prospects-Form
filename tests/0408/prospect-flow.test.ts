import { beforeEach, describe, expect, it } from "vitest";
import { createAppsScriptHarness } from "./helpers/apps-script-harness";
import { runHarnessScenario } from "./helpers/run-scenario";
import { findScenario } from "./scenarios/types";

function createHarness() {
  const harness = createAppsScriptHarness();
  const client = harness.bootstrapClient();
  return { harness, client };
}

function seedReferrer(
  harness: ReturnType<typeof createAppsScriptHarness>,
  client: ReturnType<typeof createHarness>["client"],
  overrides: Record<string, unknown> = {}
) {
  const referrersSheet = harness.workbooks.get(client.masterDataId)!.getSheetByName("Referrers")!;
  referrersSheet.appendRow([
    "CUST-001",
    "Ava",
    "Stone",
    "ava@example.com",
    "5551234567",
    "Standard Customers",
    "1 Main St",
    "TOKEN1234",
    "SECURE-001",
    "https://referrals.example.com/?ref=TOKEN1234",
    "https://drive.test/file/qr-001",
    true,
    true,
    false,
    "Invited",
    0,
    0,
    0,
    ...Object.values(overrides)
  ]);
}

function prospectSheetRows(
  harness: ReturnType<typeof createAppsScriptHarness>,
  client: ReturnType<typeof createHarness>["client"]
) {
  return harness.getSheetValues(client.masterDataId, "Prospects");
}

function expectPhaseAColumnsBlank(row: unknown[]) {
  expect(row).toHaveLength(33);
  expect(row.slice(23)).toEqual(["", "", "", "", "", "", "", "", "", ""]);
}

function expectLegacyProspectPrefix(row: unknown[], expected: unknown[]) {
  expect(row.slice(0, 23)).toEqual(expected);
}

function seedExistingProspect(
  harness: ReturnType<typeof createAppsScriptHarness>,
  client: ReturnType<typeof createHarness>["client"],
  overrides: Record<string, unknown> = {}
) {
  const prospectsSheet = harness.workbooks.get(client.masterDataId)!.getSheetByName("Prospects")!;
  prospectsSheet.appendRow([
    overrides.submissionId ?? "SUB-EXISTING",
    overrides.receivedAt ?? new Date("2026-04-08T10:00:00.000Z"),
    overrides.referralToken ?? "TOKEN1234",
    overrides.internalSecureId ?? "SECURE-001",
    overrides.refCustomerId ?? "CUST-001",
    overrides.refFirstName ?? "Ava",
    overrides.refLastName ?? "Stone",
    overrides.firstName ?? "Existing",
    overrides.lastName ?? "Prospect",
    overrides.email ?? "existing@example.com",
    overrides.phone ?? "5551112222",
    overrides.propertyAddress ?? "1 Existing St",
    overrides.comments ?? "Seed",
    overrides.status ?? "Submitted",
    overrides.confirmationEmailSent ?? false,
    overrides.followUp1Sent ?? false,
    overrides.followUp2Sent ?? false,
    overrides.webhookPosted ?? false,
    overrides.rewardStatus ?? "None",
    overrides.rewardIssued ?? false,
    overrides.rewardNotificationSent ?? false,
    overrides.duplicateCheckResult ?? "Clean",
    overrides.suspiciousFlags ?? "",
    overrides.propertyType ?? "Primary",
    overrides.propertyIndex ?? 1,
    overrides.isPrimaryProtest ?? "Yes",
    overrides.mailingAddress ?? "1 Existing St",
    overrides.submitterRole ?? "Owner",
    overrides.termsAgreedAt ?? "2026-04-08T10:00:00.000Z",
    overrides.idempotencyKey ?? "existing-idempotency-key",
    overrides.sourceIpHash ?? "existing-ip-hash",
    overrides.requestFingerprint ?? "existing-request-fingerprint",
    overrides.selfReportedReferral ?? "Friend"
  ]);
}

describe("0408 prospect flow", () => {
  let harness: ReturnType<typeof createAppsScriptHarness>;
  let client: ReturnType<typeof createHarness>["client"];

  beforeEach(() => {
    const setup = createHarness();
    harness = setup.harness;
    client = setup.client;
    seedReferrer(harness, client);
  });

  it("registerProspect writes a full prospect row and returns a submission id", () => {
    harness.setUuidSequence(["00000001-aaaa-bbbb-cccc-000000000001"]);

    const submissionId = harness.call("registerProspect", client.clientContext, {
      "Friendly Referral Token": "TOKEN1234",
      "Prospect First Name": "Jordan",
      "Prospect Last Name": "Lee",
      "Prospect Email": "Jordan@example.com",
      "Prospect Phone": "(555) 222-3333",
      "Property Address": "9 Elm St",
      "Comments": "Needs follow-up"
    });

    expect(submissionId).toBe("SUB-00000001");

    const rows = prospectSheetRows(harness, client);
    expect(rows).toHaveLength(2);
    expectLegacyProspectPrefix(rows[1], [
      "SUB-00000001",
      expect.any(Date),
      "TOKEN1234",
      "SECURE-001",
      "CUST-001",
      "Ava",
      "Stone",
      "Jordan",
      "Lee",
      "jordan@example.com",
      "(555) 222-3333",
      "9 Elm St",
      "Needs follow-up",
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
    expectPhaseAColumnsBlank(rows[1]);

    expect(
      harness.call("getProspectBySubmissionId", client.clientContext, "SUB-00000001")
    ).toMatchObject({
      "Submission ID": "SUB-00000001",
      "Prospect First Name": "Jordan",
      "Prospect Last Name": "Lee",
      "Prospect Email": "jordan@example.com",
      "Status": "Submitted",
      "Duplicate Check Result": "Clean"
    });
    expect(harness.call("getReferrerById", client.clientContext, "CUST-001")).toMatchObject({
      Status: "Lead Submitted"
    });
  });

  it("submission.valid-clean promotes the matched referrer lifecycle in the shared scenario path", async () => {
    const report = await runHarnessScenario(findScenario("submission.valid-clean"));

    expect(report.error).toBeUndefined();
    expect(
      report.after[report.clientContext.masterDataId].sheets.Referrers.rows[0]
    ).toMatchObject({
      "Customer ID": "CUST-001",
      Status: "Lead Submitted"
    });
  });

  it("registerProspect rejects invalid tokens without appending a prospect row", async () => {
    const report = await runHarnessScenario(findScenario("submission.invalid-token"));

    expect(report.result).toBeUndefined();
    expect(String(report.error)).toContain("Invalid referral token");
    expect(report.diff[report.clientContext.masterDataId].Prospects.addedRows).toHaveLength(0);
    expect(report.diff[report.clientContext.logsId].Errors.addedRows).toHaveLength(1);
  });

  it("registerProspect throttles repeat submissions by email and preserves the submission id", () => {
    const prospectsSheet = harness.workbooks.get(client.masterDataId)!.getSheetByName("Prospects")!;
    prospectsSheet.appendRow([
      "SUB-RECENT",
      new Date(),
      "TOKEN1234",
      "SECURE-001",
      "CUST-001",
      "Ava",
      "Stone",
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

    const submissionId = harness.call("registerProspect", client.clientContext, {
      "Prospect First Name": "Jordan",
      "Prospect Last Name": "Lee",
      "Prospect Email": "throttle@example.com",
      "Prospect Phone": "(555) 222-3333",
      "Property Address": "9 Elm St",
      "Comments": "Needs follow-up"
    });

    expect(submissionId).toMatch(/^SUB-/);
    const rows = prospectSheetRows(harness, client);
    expectLegacyProspectPrefix(rows[rows.length - 1], [
      submissionId,
      expect.any(Date),
      "",
      "",
      "",
      "",
      "",
      "Jordan",
      "Lee",
      "throttle@example.com",
      "(555) 222-3333",
      "9 Elm St",
      "Needs follow-up",
      "Throttled",
      false,
      false,
      false,
      false,
      "None",
      false,
      false,
      "",
      ""
    ]);
    expectPhaseAColumnsBlank(rows[rows.length - 1]);
  });

  it("markWelcomeEmailSent and markConfirmationEmailSent flip the correct flags", () => {
    harness.call("markWelcomeEmailSent", client.clientContext, "CUST-001");

    const referrers = harness.getSheetValues(client.masterDataId, "Referrers");
    expect(referrers[1]).toMatchObject([
      "CUST-001",
      "Ava",
      "Stone",
      "ava@example.com",
      "5551234567",
      "Standard Customers",
      "1 Main St",
      "TOKEN1234",
      "SECURE-001",
      "https://referrals.example.com/?ref=TOKEN1234",
      "https://drive.test/file/qr-001",
      true,
      true,
      true,
      "Invited",
      0,
      0,
      0
    ]);

    harness.call("registerProspect", client.clientContext, {
      "Friendly Referral Token": "TOKEN1234",
      "Prospect First Name": "Jordan",
      "Prospect Last Name": "Lee",
      "Prospect Email": "confirm@example.com",
      "Prospect Phone": "(555) 222-3333",
      "Property Address": "9 Elm St",
      "Comments": "Needs follow-up"
    });

    const rows = prospectSheetRows(harness, client);
    const submissionId = rows[rows.length - 1][0] as string;
    harness.call("markConfirmationEmailSent", client.clientContext, submissionId);

    const updatedRows = prospectSheetRows(harness, client);
    expectLegacyProspectPrefix(updatedRows[updatedRows.length - 1], [
      submissionId,
      expect.any(Date),
      "TOKEN1234",
      "SECURE-001",
      "CUST-001",
      "Ava",
      "Stone",
      "Jordan",
      "Lee",
      "confirm@example.com",
      "(555) 222-3333",
      "9 Elm St",
      "Needs follow-up",
      "Submitted",
      true,
      false,
      false,
      false,
      "None",
      false,
      false,
      "Clean",
      ""
    ]);
    expectPhaseAColumnsBlank(updatedRows[updatedRows.length - 1]);
  });

  it("markConfirmationEmailSent updates every row for a submission id and getProspectBySubmissionId still returns the first row", () => {
    const prospectsSheet = harness.workbooks.get(client.masterDataId)!.getSheetByName("Prospects")!;
    const submissionId = "SUB-DUP-001";

    prospectsSheet.appendRow([
      submissionId,
      new Date("2026-04-08T10:00:00.000Z"),
      "TOKEN1234",
      "SECURE-001",
      "CUST-001",
      "Ava",
      "Stone",
      "Jordan",
      "Lee",
      "confirm@example.com",
      "(555) 222-3333",
      "9 Elm St",
      "Needs follow-up",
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
    prospectsSheet.appendRow([
      submissionId,
      new Date("2026-04-08T11:00:00.000Z"),
      "TOKEN1234",
      "SECURE-001",
      "CUST-001",
      "Ava",
      "Stone",
      "Jordan",
      "Lee",
      "confirm@example.com",
      "(555) 222-3333",
      "11 Oak St",
      "Needs follow-up",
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

    harness.call("markConfirmationEmailSent", client.clientContext, submissionId);

    expect(prospectsSheet.getRange(2, 15).getValue()).toBe(true);
    expect(prospectsSheet.getRange(3, 15).getValue()).toBe(true);
    expect(harness.call("getProspectBySubmissionId", client.clientContext, submissionId)).toMatchObject({
      "Submission ID": submissionId,
      "Property Address": "9 Elm St",
      "Confirmation Email Sent": true
    });
  });

  it("registerProspectWithProperties writes a single atomic multi-row submission and runs guards once", () => {
    harness.setUuidSequence(["00000003-aaaa-bbbb-cccc-000000000003"]);

    const callCounts = {
      sanitizeSubmission: 0,
      validateProspectSubmission: 0,
      tokenExistsForClient: 0,
      checkThrottleWindowForClient: 0,
      checkDuplicateProspectForClient: 0
    };

    for (const fnName of Object.keys(callCounts) as Array<keyof typeof callCounts>) {
      const original = harness.context[fnName];
      harness.context[fnName] = (...args: unknown[]) => {
        callCounts[fnName] += 1;
        return original(...args);
      };
    }
    harness.clearEvents();

    const result = harness.call("registerProspectWithProperties", client.clientContext, {
      referralToken: "TOKEN1234",
      idempotencyKey: "idem-001",
      sourceIpHash: "ip-hash-001",
      requestFingerprint: "fp-001",
      name: "Jordan Lee",
      email: "Jordan@example.com",
      phone: "(555) 222-3333",
      mailingAddress: "55 Market St",
      propertyAddress: "9 Elm St",
      isPrimaryPropertyProtest: "Yes",
      additionalProperties: ["11 Oak Ave", "  ", "13 Pine Rd"],
      submitterRole: "Owner",
      selfReportedReferral: "Neighbor",
      termsAgreedAt: "2026-04-11T12:00:00.000Z"
    }, ["9 Elm St", "11 Oak Ave", "", "13 Pine Rd"]);

    expect(result).toEqual({
      ok: true,
      submissionId: "SUB-00000003",
      replayed: false
    });
    expect(callCounts).toEqual({
      sanitizeSubmission: 1,
      validateProspectSubmission: 1,
      tokenExistsForClient: 1,
      checkThrottleWindowForClient: 1,
      checkDuplicateProspectForClient: 1
    });

    const rows = prospectSheetRows(harness, client);
    expect(rows).toHaveLength(4);
    expect(rows.slice(1).map((row) => row[0])).toEqual([
      "SUB-00000003",
      "SUB-00000003",
      "SUB-00000003"
    ]);
    expect(rows.slice(1).map((row) => row[11])).toEqual(["9 Elm St", "11 Oak Ave", "13 Pine Rd"]);
    expect(rows.slice(1).map((row) => row[23])).toEqual(["Primary", "Additional", "Additional"]);
    expect(rows.slice(1).map((row) => row[24])).toEqual([1, 2, 3]);
    expect(rows.slice(1).map((row) => row[25])).toEqual(["Yes", "", ""]);
    expect(rows.slice(1).map((row) => row[26])).toEqual([
      "55 Market St",
      "55 Market St",
      "55 Market St"
    ]);
    expect(rows.slice(1).map((row) => row[27])).toEqual(["Owner", "Owner", "Owner"]);
    expect(rows.slice(1).map((row) => row[28])).toEqual([
      "2026-04-11T12:00:00.000Z",
      "2026-04-11T12:00:00.000Z",
      "2026-04-11T12:00:00.000Z"
    ]);
    expect(rows.slice(1).map((row) => row[29])).toEqual(["idem-001", "idem-001", "idem-001"]);
    expect(rows.slice(1).map((row) => row[30])).toEqual([
      "ip-hash-001",
      "ip-hash-001",
      "ip-hash-001"
    ]);
    expect(rows.slice(1).map((row) => row[31])).toEqual(["fp-001", "fp-001", "fp-001"]);
    expect(rows.slice(1).map((row) => row[32])).toEqual(["Neighbor", "Neighbor", "Neighbor"]);
    expect(rows[1][7]).toBe("Jordan");
    expect(rows[1][8]).toBe("Lee");
    expect(harness.call("getReferrerById", client.clientContext, "CUST-001")).toMatchObject({
      Status: "Lead Submitted"
    });

    expect(
      harness
        .getEvents()
        .filter((event) => event.action === "setValues" && event.sheetName === "Prospects")
    ).toHaveLength(1);
    expect(
      harness.getEvents().filter((event) => event.action === "appendRow" && event.sheetName === "Prospects")
    ).toHaveLength(0);
  });

  it("registerProspectWithProperties rejects hard duplicates without writing", () => {
    seedExistingProspect(harness, client, {
      submissionId: "SUB-OLD-001",
      email: "duplicate@example.com",
      phone: "5551112222",
      propertyAddress: "1 Existing St"
    });
    harness.clearEvents();

    const result = harness.call("registerProspectWithProperties", client.clientContext, {
      referralToken: "TOKEN1234",
      idempotencyKey: "idem-duplicate",
      sourceIpHash: "ip-hash-002",
      requestFingerprint: "fp-002",
      name: "Jordan Lee",
      email: "duplicate@example.com",
      phone: "(555) 222-3333",
      mailingAddress: "55 Market St",
      propertyAddress: "9 Elm St",
      isPrimaryPropertyProtest: "Yes",
      additionalProperties: ["11 Oak Ave"],
      submitterRole: "Owner",
      selfReportedReferral: "Neighbor",
      termsAgreedAt: "2026-04-11T12:00:00.000Z"
    }, ["9 Elm St", "11 Oak Ave"]);

    expect(result).toEqual({
      ok: false,
      code: "duplicate"
    });
    expect(prospectSheetRows(harness, client)).toHaveLength(2);
    expect(
      harness.getEvents().filter((event) => event.sheetName === "Prospects" && event.action === "setValues")
    ).toHaveLength(0);
  });
});
