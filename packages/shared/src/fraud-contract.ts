export type FraudChallengeProvider =
  | "turnstile"
  | "hcaptcha"
  | "recaptcha"
  | "custom";

export interface FraudSignal {
  provider: FraudChallengeProvider;
  challengeToken: string;
  sourceIpHash: string;
  requestFingerprint: string;
  deviceSignature?: string;
}

interface SafeParseSuccess<T> {
  success: true;
  data: T;
}

interface SafeParseFailure {
  success: false;
  error: {
    issues: string[];
  };
}

type SafeParseResult<T> = SafeParseSuccess<T> | SafeParseFailure;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function isProvider(value: string): value is FraudChallengeProvider {
  return ["turnstile", "hcaptcha", "recaptcha", "custom"].includes(value);
}

function validateFraudSignal(value: unknown): SafeParseResult<FraudSignal> {
  if (!isRecord(value)) {
    return {
      success: false,
      error: { issues: ["Fraud signal must be an object."] }
    };
  }

  const provider = asString(value.provider);
  const signal: FraudSignal = {
    provider: isProvider(provider) ? provider : "custom",
    challengeToken: asString(value.challengeToken),
    sourceIpHash: asString(value.sourceIpHash),
    requestFingerprint: asString(value.requestFingerprint),
    deviceSignature: asString(value.deviceSignature) || undefined
  };

  const issues: string[] = [];
  if (!isProvider(provider)) {
    issues.push("Provider must be a supported challenge provider.");
  }
  if (!signal.challengeToken) {
    issues.push("Challenge token is required.");
  }
  if (!signal.sourceIpHash) {
    issues.push("Source IP hash is required.");
  }
  if (!signal.requestFingerprint) {
    issues.push("Request fingerprint is required.");
  }

  if (issues.length > 0) {
    return {
      success: false,
      error: { issues }
    };
  }

  return {
    success: true,
    data: signal
  };
}

export const fraudSignalSchema = {
  safeParse(value: unknown) {
    return validateFraudSignal(value);
  }
};
