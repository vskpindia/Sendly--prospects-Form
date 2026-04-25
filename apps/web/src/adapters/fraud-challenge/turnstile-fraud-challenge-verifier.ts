import type {
  FraudChallengeVerificationInput,
  FraudChallengeVerificationResult,
  FraudChallengeVerifier
} from "./fraud-challenge-verifier";

const TURNSTILE_VERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

function getTurnstileSecret(): string {
  const secret = process.env.SENDLY_TURNSTILE_SECRET_KEY;
  if (!secret) {
    throw new Error(
      "Missing Turnstile config. Set SENDLY_TURNSTILE_SECRET_KEY."
    );
  }
  return secret;
}

interface TurnstileResponse {
  success: boolean;
  "error-codes"?: string[];
}

/**
 * Verifies Cloudflare Turnstile challenge tokens via the siteverify API.
 *
 * @see https://developers.cloudflare.com/turnstile/get-started/server-side-validation/
 */
export class TurnstileFraudChallengeVerifier implements FraudChallengeVerifier {
  async verify(
    input: FraudChallengeVerificationInput
  ): Promise<FraudChallengeVerificationResult> {
    const secret = getTurnstileSecret();

    try {
      const formData = new URLSearchParams();
      formData.append("secret", secret);
      formData.append("response", input.challengeToken);
      formData.append("remoteip", input.sourceIpHash);

      const response = await fetch(TURNSTILE_VERIFY_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: formData.toString()
      });

      if (!response.ok) {
        return {
          ok: false,
          provider: input.provider,
          reason: `turnstile-api-error: HTTP ${response.status}`
        };
      }

      const result: TurnstileResponse = await response.json();

      if (result.success) {
        return { ok: true, provider: input.provider };
      }

      const errorCodes = result["error-codes"] ?? [];
      return {
        ok: false,
        provider: input.provider,
        reason: `challenge-verification-failed: ${errorCodes.join(", ") || "unknown"}`
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "unknown error";
      return {
        ok: false,
        provider: input.provider,
        reason: `turnstile-network-error: ${message}`
      };
    }
  }
}
