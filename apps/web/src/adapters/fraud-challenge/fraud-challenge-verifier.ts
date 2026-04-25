import type { FraudChallengeProvider } from "@sendly/shared";

export interface FraudChallengeVerificationInput {
  provider: FraudChallengeProvider;
  challengeToken: string;
  sourceIpHash: string;
  requestFingerprint: string;
}

export interface FraudChallengeVerificationResult {
  ok: boolean;
  provider: FraudChallengeProvider;
  reason?: string;
}

export interface FraudChallengeVerifier {
  verify(
    input: FraudChallengeVerificationInput
  ): Promise<FraudChallengeVerificationResult>;
}
