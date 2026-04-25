export const mockPublicConfig = {
  companyName: "Sendly Public Intake",
  formIntro: "Tell us about your project and we will route it."
} as const;

export const mockFraudChallengeFixtures = {
  acceptedToken: "turnstile-accept-fixture",
  rejectedToken: "turnstile-reject-fixture"
} as const;

export function isMockFraudChallengeAccepted(
  provider: string,
  challengeToken: string
): boolean {
  return (
    provider === "turnstile" &&
    challengeToken === mockFraudChallengeFixtures.acceptedToken
  );
}

export const mockConfirmationQueueDecisions = {
  acceptedSubmissionId: "submission-0001",
  suppressedSubmissionId: "submission-suppress-fixture"
} as const;

export const mockProspectWriterFixtures = {
  throttledEmail: "throttle@example.com",
  duplicateEmail: "duplicate@example.com",
  suppressedQueueEmail: "queue-suppress@example.com"
} as const;
