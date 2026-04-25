import { describe, expect, it } from "vitest";
import { createAppsScriptHarness } from "./helpers/apps-script-harness";

type Harness = ReturnType<typeof createAppsScriptHarness>;

function appendReferrer(
  harness: Harness,
  masterDataId: string,
  opts: {
    token: string;
    customerId?: string;
    firstName?: string;
    email?: string;
    linkGenerated?: boolean;
    welcomeEmailSent?: boolean;
  }
) {
  const sheet = harness.workbooks.get(masterDataId)?.getSheetByName("Referrers");
  if (!sheet) throw new Error("Referrers sheet not found");
  sheet.appendRow([
    opts.customerId ?? "CUST-001",
    opts.firstName ?? "Ava",
    "Stone",
    opts.email ?? "ava@example.com",
    "5551234567",
    "Standard Customers",
    "1 Main St",
    opts.token,
    "SECURE-001",
    `https://ref.example.com/?ref=${opts.token}`,
    "https://drive.test/qr",
    opts.linkGenerated ?? true,
    true,
    opts.welcomeEmailSent ?? false,
    "Active",
    0, 0, 0
  ]);
}

describe("getSidebarData", () => {
  it("returns { job: null, kpis: null } when no CLIENT_ID is set", () => {
    const harness = createAppsScriptHarness();
    harness.bootstrapClient(); // ensures sheets exist but doesn't set CLIENT_ID
    harness.scriptProperties.delete("CLIENT_ID");

    const result = harness.call<{ job: unknown; kpis: unknown }>("getSidebarData");
    expect(result.job).toBeNull();
    expect(result.kpis).toBeNull();
  });

  it("returns zero KPIs when the client has no referrers or prospects", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();
    harness.setScriptProperty("CLIENT_ID", client.clientId);

    const result = harness.call<{
      job: unknown;
      kpis: { totalReferrers: number; activeLinks: number; totalProspects: number; emailsSent: number };
    }>("getSidebarData");

    expect(result.job).toBeNull();
    expect(result.kpis).toBeDefined();
    expect(result.kpis!.totalReferrers).toBe(0);
    expect(result.kpis!.activeLinks).toBe(0);
    expect(result.kpis!.totalProspects).toBe(0);
    expect(result.kpis!.emailsSent).toBe(0);
  });

  it("counts referrers, active links, and emails sent correctly", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();
    harness.setScriptProperty("CLIENT_ID", client.clientId);

    // 3 referrers: 2 with links generated, 1 with email sent
    appendReferrer(harness, client.masterDataId, {
      token: "TOK01", customerId: "CUST-01",
      linkGenerated: true, welcomeEmailSent: true
    });
    appendReferrer(harness, client.masterDataId, {
      token: "TOK02", customerId: "CUST-02",
      linkGenerated: true, welcomeEmailSent: false
    });
    appendReferrer(harness, client.masterDataId, {
      token: "TOK03", customerId: "CUST-03",
      linkGenerated: false, welcomeEmailSent: false
    });

    // 2 prospects
    const prospectsSheet = harness.workbooks.get(client.masterDataId)?.getSheetByName("Prospects");
    prospectsSheet?.appendRow(["SUB-001", new Date(), "TOK01", "SEC-001", "CUST-01",
      "Ava", "Stone", "Jane", "Doe", "jane@example.com", "5559999", "99 Oak",
      "", "Submitted", false, false, false, false, "None", false, false, "Clean", "",
      "", "", "", "", "", "", "", "", "", ""]);
    prospectsSheet?.appendRow(["SUB-002", new Date(), "TOK01", "SEC-001", "CUST-01",
      "Ava", "Stone", "Bob", "Smith", "bob@example.com", "5558888", "12 Pine",
      "", "Submitted", false, false, false, false, "None", false, false, "Clean", "",
      "", "", "", "", "", "", "", "", "", ""]);

    const result = harness.call<{
      job: unknown;
      kpis: { totalReferrers: number; activeLinks: number; totalProspects: number; emailsSent: number };
    }>("getSidebarData");

    expect(result.kpis!.totalReferrers).toBe(3);
    expect(result.kpis!.activeLinks).toBe(2);   // 2 with linkGenerated === true
    expect(result.kpis!.emailsSent).toBe(1);    // 1 with welcomeEmailSent === true
    expect(result.kpis!.totalProspects).toBe(2);
  });

  it("returns current job status when a job is in progress", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();
    harness.setScriptProperty("CLIENT_ID", client.clientId);

    // Seed a job row in Job Status
    const jobSheet = harness.workbooks.get(client.logsId)?.getSheetByName("Job Status");
    const now = new Date().toISOString();
    jobSheet?.appendRow([
      "JOB-001", "Generate Referral Links", "Running",
      10, 3, 0, 0, now, now, "In progress"
    ]);

    const result = harness.call<{
      job: { jobId: string; jobType: string; status: string; processedRows: number } | null;
      kpis: unknown;
    }>("getSidebarData");

    expect(result.job).not.toBeNull();
    expect(result.job!.jobId).toBe("JOB-001");
    expect(result.job!.jobType).toBe("Generate Referral Links");
    expect(result.job!.status).toBe("Running");
    expect(result.job!.processedRows).toBe(3);
  });

  it("does not throw when Referrers sheet is empty (header-only)", () => {
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();
    harness.setScriptProperty("CLIENT_ID", client.clientId);

    // Sheet exists but no data rows
    expect(() => harness.call("getSidebarData")).not.toThrow();
  });
});
