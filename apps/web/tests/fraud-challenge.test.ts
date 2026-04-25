import { describe, expect, it } from "vitest";
import { verifyFraudChallenge } from "../src/security/verify-fraud-challenge";

describe("verifyFraudChallenge", () => {
  it("returns a rejected outcome when provider verification fails", async () => {
    const result = await verifyFraudChallenge({
      provider: "turnstile",
      challengeToken: "bad-challenge",
      sourceIpHash: "ip-1",
      requestFingerprint: "fp-1"
    });

    expect(result.ok).toBe(false);
  });
});
