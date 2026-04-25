import type { FraudChallengeVerifier } from "../adapters/fraud-challenge/fraud-challenge-verifier";
import { MockFraudChallengeVerifier } from "../adapters/fraud-challenge/mock-fraud-challenge-verifier";
import { TurnstileFraudChallengeVerifier } from "../adapters/fraud-challenge/turnstile-fraud-challenge-verifier";
import type { PublicConfigProvider } from "../adapters/public-config/public-config-provider";
import { MockPublicConfigProvider } from "../adapters/public-config/mock-public-config-provider";

export interface AppContainer {
  publicConfigProvider: PublicConfigProvider;
  fraudChallengeVerifier: FraudChallengeVerifier;
}

type ContainerMode = "test" | "live";

function resolveMode(): ContainerMode {
  if (process.env.SENDLY_TURNSTILE_SECRET_KEY) {
    return "live";
  }
  return "test";
}

export function createAppContainer(
  options: { mode: ContainerMode } = { mode: resolveMode() }
): AppContainer {
  if (options.mode === "live") {
    return {
      publicConfigProvider: new MockPublicConfigProvider(),
      fraudChallengeVerifier: new TurnstileFraudChallengeVerifier()
    };
  }

  return {
    publicConfigProvider: new MockPublicConfigProvider(),
    fraudChallengeVerifier: new MockFraudChallengeVerifier()
  };
}
