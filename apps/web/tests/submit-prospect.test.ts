import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockFraudChallengeFixtures } from "../src/fixtures/mock-adapter-fixtures";

const mocks = vi.hoisted(() => ({
  verifyFraudChallenge: vi.fn(),
  signPrivateAppendRequest: vi.fn(),
  getPublicRuntimeConfig: vi.fn(),
  fetch: vi.fn()
}));

vi.mock("../src/security/verify-fraud-challenge", () => ({
  verifyFraudChallenge: mocks.verifyFraudChallenge
}));

vi.mock("../src/internal/private-append-client", () => ({
  signPrivateAppendRequest: mocks.signPrivateAppendRequest
}));

vi.mock("../src/config", () => ({
  getPublicRuntimeConfig: mocks.getPublicRuntimeConfig
}));

import { submitProspect } from "../src/services/submit-prospect";

function validPayload(overrides: Record<string, unknown> = {}) {
  return {
    referralToken: "abc123456789def0",
    challengeToken: mockFraudChallengeFixtures.acceptedToken,
    name: "Ava Stone",
    email: "ava@example.com",
    phone: "+15551234567",
    mailingAddress: "100 Home St",
    propertyAddress: "1 Main St",
    isPrimaryPropertyProtest: "Yes",
    additionalProperties: [],
    submitterRole: "Property Owner",
    selfReportedReferral: "",
    termsAgreedAt: "2026-04-07T00:00:00.000Z",
    ...overrides
  };
}

function mockSuccessResponse(submissionId = "SUB-00000001") {
  return new Response(
    JSON.stringify({ ok: true, submissionId, replayed: false }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
}

function mockDuplicateResponse() {
  return new Response(
    JSON.stringify({
      ok: false,
      code: "duplicate",
      error: "We've already received your submission."
    }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
}

function mockInvalidTokenResponse() {
  return new Response(
    JSON.stringify({
      ok: false,
      code: "invalid_token",
      error: "Invalid referral token"
    }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
}

function mock5xxResponse() {
  return new Response("Internal Server Error", { status: 500 });
}

describe("submitProspect", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mocks.verifyFraudChallenge.mockReset();
    mocks.signPrivateAppendRequest.mockReset();
    mocks.getPublicRuntimeConfig.mockReset();
    mocks.fetch.mockReset();

    // Default: stub fetch globally
    globalThis.fetch = mocks.fetch;

    mocks.getPublicRuntimeConfig.mockReturnValue({
      signingSecret: "test-secret",
      signingKeyId: "current",
      appsScriptUrl: "https://script.google.com/macros/s/FAKE/exec"
    });

    mocks.signPrivateAppendRequest.mockResolvedValue({
      timestamp: "2026-04-11T00:00:00.000Z",
      nonce: "test-nonce-uuid",
      keyId: "current",
      signature: "test-signature",
      payload: { referralToken: "abc123456789def0" }
    });

    mocks.verifyFraudChallenge.mockResolvedValue({
      ok: true,
      provider: "turnstile"
    });
  });

  it("returns Accepted with submissionId on success", async () => {
    mocks.fetch.mockResolvedValue(mockSuccessResponse("SUB-AAAABBBB"));

    const result = await submitProspect(validPayload());

    expect(result.status).toBe("Accepted");
    expect(result.submissionId).toBe("SUB-AAAABBBB");
    expect(result.replayed).toBe(false);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(mocks.signPrivateAppendRequest).toHaveBeenCalledTimes(1);
  });

  it("returns Duplicate when doPost reports a duplicate", async () => {
    mocks.fetch.mockResolvedValue(mockDuplicateResponse());

    const result = await submitProspect(validPayload());

    expect(result.status).toBe("Duplicate");
    expect(result.replayed).toBe(false);
  });

  it("returns InvalidToken when doPost reports invalid_token", async () => {
    mocks.fetch.mockResolvedValue(mockInvalidTokenResponse());

    const result = await submitProspect(validPayload());

    expect(result.status).toBe("InvalidToken");
    expect(result.replayed).toBe(false);
  });

  it("retries once on a 5xx response and returns ServiceUnavailable on final failure", async () => {
    mocks.fetch
      .mockResolvedValueOnce(mock5xxResponse())
      .mockResolvedValueOnce(mock5xxResponse());

    const result = await submitProspect(validPayload());

    expect(result.status).toBe("ServiceUnavailable");
    // First call fails with 5xx, retry also fails
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
  });

  it("retries once on network error and succeeds on retry", async () => {
    mocks.fetch
      .mockRejectedValueOnce(new Error("network failure"))
      .mockResolvedValueOnce(mockSuccessResponse("SUB-RETRY-OK"));

    const result = await submitProspect(validPayload());

    expect(result.status).toBe("Accepted");
    expect(result.submissionId).toBe("SUB-RETRY-OK");
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
  });

  it("rejects bot submissions via honeypot before reaching the network", async () => {
    const result = await submitProspect(
      validPayload({ website: "spam-link.com" })
    );

    expect(result.status).toBe("Rejected");
    expect(result.reasons).toContain("bot-detected");
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("rejects when the Turnstile challenge fails", async () => {
    mocks.verifyFraudChallenge.mockResolvedValue({
      ok: false,
      provider: "turnstile"
    });

    const result = await submitProspect(validPayload());

    expect(result.status).toBe("FailedChallenge");
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("rejects invalid payloads before reaching the network", async () => {
    const result = await submitProspect({ name: "Missing fields" });

    expect(result.status).toBe("Rejected");
    expect(result.reasons).toBeDefined();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("passes the envelope directly as the fetch body", async () => {
    const mockEnvelope = {
      timestamp: "2026-04-11T12:00:00.000Z",
      nonce: "unique-nonce",
      keyId: "current",
      signature: "hex-sig",
      payload: { referralToken: "abc123456789def0" }
    };
    mocks.signPrivateAppendRequest.mockResolvedValue(mockEnvelope);
    mocks.fetch.mockResolvedValue(mockSuccessResponse());

    await submitProspect(validPayload());

    const fetchCall = mocks.fetch.mock.calls[0];
    expect(fetchCall[0]).toBe(
      "https://script.google.com/macros/s/FAKE/exec"
    );
    const sentBody = JSON.parse(fetchCall[1].body as string);
    expect(sentBody).toEqual(mockEnvelope);
  });
});
