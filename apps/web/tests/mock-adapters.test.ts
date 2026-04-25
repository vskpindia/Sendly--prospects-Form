import { describe, expect, it } from "vitest";
import { createAppContainer } from "../src/lib/container";
import {
  mockFraudChallengeFixtures,
  mockPublicConfig
} from "../src/fixtures/mock-adapter-fixtures";

describe("createAppContainer", () => {
  it("uses fixture-backed mocks for config and fraud challenge in test mode", async () => {
    const container = createAppContainer({ mode: "test" });

    const publicConfig = await container.publicConfigProvider.getPublicConfig();

    const challengeAccepted = await container.fraudChallengeVerifier.verify({
      provider: "turnstile",
      challengeToken: mockFraudChallengeFixtures.acceptedToken,
      sourceIpHash: "ip-accept",
      requestFingerprint: "fp-accept"
    });
    const challengeRejected = await container.fraudChallengeVerifier.verify({
      provider: "turnstile",
      challengeToken: mockFraudChallengeFixtures.rejectedToken,
      sourceIpHash: "ip-reject",
      requestFingerprint: "fp-reject"
    });
    const providerMismatchRejected = await container.fraudChallengeVerifier.verify({
      provider: "hcaptcha",
      challengeToken: mockFraudChallengeFixtures.acceptedToken,
      sourceIpHash: "ip-mismatch",
      requestFingerprint: "fp-mismatch"
    });

    expect(publicConfig).toEqual(mockPublicConfig);
    expect(challengeAccepted.ok).toBe(true);
    expect(challengeRejected.ok).toBe(false);
    expect(providerMismatchRejected.ok).toBe(false);
    expect(challengeRejected.reason).toBe("challenge-verification-failed");
    expect(providerMismatchRejected.reason).toBe("challenge-verification-failed");
  });
});
