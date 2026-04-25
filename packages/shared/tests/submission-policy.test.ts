import { describe, expect, it } from "vitest";
import { evaluateSubmissionPolicy } from "../src/submission-policy";

describe("evaluateSubmissionPolicy", () => {
  it("marks a repeat submission inside the throttle window as Throttled", () => {
    const result = evaluateSubmissionPolicy({
      existingProspects: [
        {
          normalizedEmail: "ava@example.com",
          normalizedPhone: "+15551234567",
          normalizedAddress: "1 main st",
          householdKey: "main-st-household",
          receivedAt: "2026-04-03T10:00:00.000Z"
        }
      ],
      incoming: {
        normalizedEmail: "ava@example.com",
        normalizedPhone: "+15551234567",
        normalizedAddress: "1 main st",
        householdKey: "main-st-household",
        receivedAt: "2026-04-03T12:00:00.000Z"
      },
      throttleHours: 24
    });

    expect(result.status).toBe("Throttled");
    expect(result.sendConfirmation).toBe(false);
  });
});
