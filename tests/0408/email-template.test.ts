import { afterEach, describe, expect, it, vi } from "vitest";
import { runHarnessScenario } from "./helpers/run-scenario";
import { findScenario } from "./scenarios/types";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("email.template-rendering", () => {
  it("renders the welcome template with merge variables substituted", () => {
    const report = runHarnessScenario(findScenario("email.template-rendering"));

    expect(report.error).toBeUndefined();

    // renderTemplate returns { subject, preheader, htmlBody }
    const result = report.result as
      | { subject: string; preheader: string; htmlBody: string }
      | undefined;
    expect(result).toBeDefined();
    expect(typeof result!.subject).toBe("string");
    expect(typeof result!.preheader).toBe("string");
    expect(typeof result!.htmlBody).toBe("string");

    // Provided merge variables should be substituted into the subject and body
    expect(result!.subject).toContain("Template");
    expect(result!.subject).not.toContain("{{referrer_first_name}}");

    expect(result!.htmlBody).toContain("Template");
    expect(result!.htmlBody).toContain("https://referrals.example.com/?ref=TTOKEN01");
    expect(result!.htmlBody).not.toContain("{{referrer_first_name}}");
    expect(result!.htmlBody).not.toContain("{{referral_link}}");

    // company_name is auto-populated from Brand Settings and must be substituted too
    expect(result!.htmlBody).not.toContain("{{company_name}}");

    // renderTemplate is pure — no Gmail, Drive, or trigger side effects
    const gmailEvents = report.events.filter((e) => e.source === "GmailApp");
    expect(gmailEvents.length).toBe(0);
    const driveEvents = report.events.filter(
      (e) => e.source === "DriveApp" && e.action === "createFolder"
    );
    expect(driveEvents.length).toBe(0);
  });
});
