import type {
  FraudChallengeVerificationInput,
  FraudChallengeVerificationResult,
  FraudChallengeVerifier
} from "./fraud-challenge-verifier";
import { isMockFraudChallengeAccepted } from "../../fixtures/mock-adapter-fixtures";

export class MockFraudChallengeVerifier implements FraudChallengeVerifier {
  async verify(
    input: FraudChallengeVerificationInput
  ): Promise<FraudChallengeVerificationResult> {
    const ok = isMockFraudChallengeAccepted(
      input.provider,
      input.challengeToken
    );

    return {
      ok,
      provider: input.provider,
      reason: ok ? undefined : "challenge-verification-failed"
    };
  }
}
