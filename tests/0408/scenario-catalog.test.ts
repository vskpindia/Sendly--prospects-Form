import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  loadSharedFixtureDefinition,
  loadSharedScenarioCatalog
} from "./scenarios/shared-catalog";
import { allScenarios, findScenario } from "./scenarios/types";

describe("0408 scenario catalog", () => {
  it("derives the node scenario catalog from the shared TestSupport catalog", () => {
    const sharedScenarios = loadSharedScenarioCatalog();
    const sharedFixture = loadSharedFixtureDefinition("submission.valid-clean");

    expect(sharedScenarios).toEqual(allScenarios);
    expect(sharedFixture).toMatchObject({
      client: {
        clientId: "client-0408",
        adminEmail: "admin@example.com"
      },
      referrers: [
        expect.objectContaining({
          referralToken: "VALIDTOKEN1",
          status: "Invited"
        })
      ],
      prospects: []
    });
  });

  it("defines the core scenario set with runtime-shaped payloads and observability expectations", () => {
    const names = allScenarios.map((scenario) => scenario.name);

    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual(
      expect.arrayContaining([
        "submission.valid-clean",
        "submission.throttled-repeat",
        "submission.invalid-token",
        "submission.dry-run",
        "submission.multi-property-valid",
        "submission.multi-property-hard-duplicate",
        "submission.idempotency-replay",
        "submission.envelope-invalid-signature",
        "submission.envelope-timestamp-skew",
        "submission.envelope-replay-nonce",
        "submission.concurrent-lock",
        "admin.unauthorized-menu",
        "admin.no-active-client-menu",
        "admin.paused-menu",
        "onboarding.rerun-existing-workspace",
        "onboarding.missing-sheet-recovery",
        "onboarding.share-failures-logged",
        "referral.rerun-single-link-generation",
        "token-index.cache-miss-rebuild",
        "token-index.garbage-token-negative-cache",
        "dashboard.multi-property-count",
        "trigger.follow-up-wrapper"
      ])
    );

    for (const scenario of allScenarios) {
      expect(scenario.expected).toEqual(
        expect.objectContaining({
          sheetDiffSummary: expect.any(Object),
          eventTraceAssertions: expect.any(Array),
          sideEffects: expect.any(Object)
        })
      );
      expect(
        Object.prototype.hasOwnProperty.call(scenario.expected, "result") ||
          Object.prototype.hasOwnProperty.call(scenario.expected, "error")
      ).toBe(true);
    }

    const clean = findScenario("submission.valid-clean");
    expect(clean.payload).toMatchObject({
      "Friendly Referral Token": "TOKEN1234",
      "Prospect First Name": "Jordan",
      "Prospect Last Name": "Lee",
      "Prospect Email": "Jordan@example.com",
      "Prospect Phone": "(555) 222-3333",
      "Property Address": "9 Elm St",
      Comments: "Needs follow-up"
    });
    expect(clean.payload).not.toHaveProperty("referralToken");
    expect(clean.expected.result).toBe("SUB-00000001");
    expect(clean.expected.sheetDiffSummary).toMatchObject({
      Prospects: {
        addedRows: 1,
        changedCells: 0
      }
    });

    const throttled = findScenario("submission.throttled-repeat");
    expect(throttled.payload).toMatchObject({
      "Friendly Referral Token": "TOKEN1234",
      "Prospect Email": "throttle@example.com"
    });
    expect(throttled.payload).not.toHaveProperty("referralToken");
    expect(throttled.expected.result).toBe("SUB-00000002");

    const invalidToken = findScenario("submission.invalid-token");
    expect(invalidToken.payload).toMatchObject({
      "Friendly Referral Token": "NOPE1234",
      "Prospect First Name": "Jordan",
      "Prospect Last Name": "Lee"
    });
    expect(invalidToken.expected.error).toBe("Invalid referral token");
    expect(invalidToken.expected.eventTraceAssertions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "SpreadsheetApp",
          action: "appendRow",
          sheetName: "Errors"
        })
      ])
    );

    const admin = findScenario("admin.unauthorized-menu");
    expect(typeof admin.payload).toBe("string");
    expect(admin.payload).toBe("refreshDashboard");
    expect(admin.expected.result).toBeUndefined();
    expect(admin.expected.error).toBeUndefined();
    expect(admin.expected.sheetDiffSummary).toMatchObject({
      Referrers: {
        addedRows: 0,
        changedCells: 0
      }
    });
    expect(admin.expected.sheetDiffSummary).not.toHaveProperty("Logs");

    const multiProperty = findScenario("submission.multi-property-valid");
    expect(multiProperty.functionName).toBe("doPost");
    expect(multiProperty.expected.result).toBe("SUB-00000003");

    const invalidSignature = findScenario("submission.envelope-invalid-signature");
    expect(invalidSignature.functionName).toBe("doPost");
    expect(invalidSignature.expected.error).toBe("unauthorized");

    const dryRun = findScenario("submission.dry-run");
    expect(dryRun.functionName).toBe("doPost");
    expect(dryRun.expected.result).toBe("SUB-00000009");

    const cacheMiss = findScenario("token-index.cache-miss-rebuild");
    expect(cacheMiss.functionName).toBe("doPost");
    expect(cacheMiss.expected.result).toBe("SUB-00000008");
  });

  it("resolves the shared catalog against the caller-supplied workspace root", () => {
    const tempWorkspace = mkdtempSync(join(tmpdir(), "sendly-shared-catalog-"));
    mkdirSync(join(tempWorkspace, "0408"), { recursive: true });
    mkdirSync(join(tempWorkspace, "tests/0408/fixtures/submission"), { recursive: true });
    writeFileSync(
      join(tempWorkspace, "0408/TestSupport.js"),
      readFileSync("0408/TestSupport.js", "utf8"),
      "utf8"
    );
    writeFileSync(
      join(tempWorkspace, "tests/0408/fixtures/submission/valid-clean.json"),
      readFileSync("tests/0408/fixtures/submission/valid-clean.json", "utf8"),
      "utf8"
    );

    const sharedScenarios = loadSharedScenarioCatalog(tempWorkspace);
    const sharedFixture = loadSharedFixtureDefinition("submission.valid-clean", tempWorkspace);

    expect(sharedScenarios[0].fixture.replace(/\\/g, "/")).toContain(
      tempWorkspace.replace(/\\/g, "/")
    );
    expect(sharedFixture).toMatchObject({
      referrers: [
        expect.objectContaining({
          referralToken: "VALIDTOKEN1"
        })
      ]
    });
  });

  it("falls back to the scenario name when fixtureName is omitted from TestSupport", () => {
    const tempWorkspace = mkdtempSync(join(tmpdir(), "sendly-shared-catalog-fallback-"));
    mkdirSync(join(tempWorkspace, "0408"), { recursive: true });
    mkdirSync(join(tempWorkspace, "tests/0408/fixtures"), { recursive: true });
    writeFileSync(
      join(tempWorkspace, "0408/TestSupport.js"),
      [
        "var TEST_FIXTURES_ = {",
        "  \"no-fixture-name\": {",
        "    client: { clientId: \"client-0408\" },",
        "    sessionEmail: \"admin@example.com\"",
        "  }",
        "};",
        "var TEST_SCENARIOS_ = {",
        "  \"no-fixture-name\": {",
        "    functionName: \"noop\",",
        "    payload: {},",
        "    expected: { sheetDiffSummary: {}, eventTraceAssertions: [], sideEffects: {} }",
        "  }",
        "};"
      ].join("\n"),
      "utf8"
    );
    writeFileSync(
      join(tempWorkspace, "tests/0408/fixtures/no-fixture-name.json"),
      JSON.stringify({ shared: true }, null, 2),
      "utf8"
    );

    const sharedScenarios = loadSharedScenarioCatalog(tempWorkspace);

    expect(sharedScenarios[0].fixture.replace(/\\/g, "/")).toContain(
      "tests/0408/fixtures/no-fixture-name.json"
    );
  });
});
