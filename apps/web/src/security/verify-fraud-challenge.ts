import type { FraudSignal } from "@sendly/shared";
import { createAppContainer } from "../lib/container";

export async function verifyFraudChallenge(input: FraudSignal) {
  const { fraudChallengeVerifier } = createAppContainer();
  return fraudChallengeVerifier.verify(input);
}
