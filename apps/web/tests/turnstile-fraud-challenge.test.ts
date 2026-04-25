import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TurnstileFraudChallengeVerifier } from "../src/adapters/fraud-challenge/turnstile-fraud-challenge-verifier";
import type { FraudChallengeVerificationInput } from "../src/adapters/fraud-challenge/fraud-challenge-verifier";

describe("TurnstileFraudChallengeVerifier", () => {
  let verifier: TurnstileFraudChallengeVerifier;
  const originalFetch = globalThis.fetch;

  const validInput: FraudChallengeVerificationInput = {
    provider: "turnstile",
    challengeToken: "test-challenge-token",
    sourceIpHash: "hashed-ip-123",
    requestFingerprint: "fp-abc"
  };

  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv("SENDLY_TURNSTILE_SECRET_KEY", "test-secret-key");
    verifier = new TurnstileFraudChallengeVerifier();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.unstubAllEnvs();
  });

  it("throws when SENDLY_TURNSTILE_SECRET_KEY is missing", async () => {
    vi.stubEnv("SENDLY_TURNSTILE_SECRET_KEY", "");

    await expect(verifier.verify(validInput)).rejects.toThrow(
      /SENDLY_TURNSTILE_SECRET_KEY/
    );
  });

  it("returns ok: true when Turnstile API confirms the challenge", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ success: true })
    });

    const result = await verifier.verify(validInput);

    expect(result.ok).toBe(true);
    expect(result.provider).toBe("turnstile");
    expect(result.reason).toBeUndefined();

    // Verify the correct URL and body were sent
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" }
      })
    );

    // Verify the form body contains the right parameters
    const callArgs = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = callArgs[1].body;
    expect(body).toContain("secret=test-secret-key");
    expect(body).toContain("response=test-challenge-token");
    expect(body).toContain("remoteip=hashed-ip-123");
  });

  it("returns ok: false with error codes when Turnstile rejects the challenge", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          success: false,
          "error-codes": ["invalid-input-response", "timeout-or-duplicate"]
        })
    });

    const result = await verifier.verify(validInput);

    expect(result.ok).toBe(false);
    expect(result.provider).toBe("turnstile");
    expect(result.reason).toContain("invalid-input-response");
    expect(result.reason).toContain("timeout-or-duplicate");
  });

  it("returns ok: false with unknown reason when error-codes is empty", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          success: false,
          "error-codes": []
        })
    });

    const result = await verifier.verify(validInput);

    expect(result.ok).toBe(false);
    expect(result.reason).toContain("unknown");
  });

  it("returns ok: false when the Turnstile API returns a non-200 status", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: () => Promise.resolve({})
    });

    const result = await verifier.verify(validInput);

    expect(result.ok).toBe(false);
    expect(result.reason).toContain("HTTP 503");
  });

  it("returns ok: false with network error when fetch throws", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("DNS resolution failed"));

    const result = await verifier.verify(validInput);

    expect(result.ok).toBe(false);
    expect(result.provider).toBe("turnstile");
    expect(result.reason).toContain("DNS resolution failed");
    expect(result.reason).toContain("turnstile-network-error");
  });

  it("handles non-Error throw objects gracefully", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue("string error");

    const result = await verifier.verify(validInput);

    expect(result.ok).toBe(false);
    expect(result.reason).toContain("unknown error");
  });
});
