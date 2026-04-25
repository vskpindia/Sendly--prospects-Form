import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  submitProspect: vi.fn(),
  redactRequestLog: vi.fn((value) => value),
  enforceRequestGuards: vi.fn()
}));

vi.mock("../src/services/submit-prospect", () => ({
  submitProspect: mocks.submitProspect
}));

vi.mock("../src/logging/safe-request-log", () => ({
  redactRequestLog: mocks.redactRequestLog
}));

vi.mock("../src/security/request-guards", () => ({
  enforceRequestGuards: mocks.enforceRequestGuards,
  resetRequestGuardState: vi.fn()
}));

import { POST } from "../app/api/referrals/submit/route";

function validPayload(overrides: Record<string, unknown> = {}) {
  return {
    referralToken: "abc123456789def0",
    challengeToken: "turnstile-accept-fixture",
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

describe("POST /api/referrals/submit", () => {
  beforeEach(() => {
    mocks.submitProspect.mockReset();
    mocks.enforceRequestGuards.mockReset();
  });

  it("returns a canonical payload when request guards reject the request", async () => {
    mocks.enforceRequestGuards.mockReturnValueOnce({
      allowed: false,
      reasons: ["origin-not-allowed"]
    });
    const request = new Request("http://localhost/api/referrals/submit", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://evil.example.com"
      },
      body: JSON.stringify(validPayload())
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      status: "Rejected",
      confirmationStatus: "NotQueued",
      replayed: false,
      reasons: ["origin-not-allowed"]
    });
    expect(mocks.redactRequestLog).toHaveBeenCalledWith({
      status: "Rejected",
      confirmationStatus: "NotQueued",
      replayed: false,
      reasons: ["origin-not-allowed"]
    });
  });

  it("returns a canonical payload for invalid JSON", async () => {
    mocks.enforceRequestGuards
      .mockReturnValueOnce({ allowed: true, reasons: [] })
      .mockReturnValueOnce({ allowed: true, reasons: [] });
    const request = new Request("http://localhost/api/referrals/submit", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://preview.sendly.test"
      },
      body: "{"
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      status: "Rejected",
      confirmationStatus: "NotQueued",
      replayed: false,
      reasons: ["invalid-json"]
    });
  });

  it("returns the canonical generic failure when submission processing throws", async () => {
    mocks.enforceRequestGuards
      .mockReturnValueOnce({ allowed: true, reasons: [] })
      .mockReturnValueOnce({ allowed: true, reasons: [] });
    mocks.submitProspect.mockImplementationOnce(async () => {
      throw new Error("boom");
    });

    const request = new Request("http://localhost/api/referrals/submit", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://preview.sendly.test"
      },
      body: JSON.stringify(validPayload())
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body).toEqual({
      status: "Rejected",
      confirmationStatus: "NotQueued",
      replayed: false,
      reasons: ["submission-failed"]
    });
  });

  it("preserves canonical rejection shape when the service rejects a submission", async () => {
    mocks.enforceRequestGuards
      .mockReturnValueOnce({ allowed: true, reasons: [] })
      .mockReturnValueOnce({ allowed: true, reasons: [] });
    mocks.submitProspect.mockResolvedValueOnce({
      status: "Rejected",
      confirmationStatus: "NotQueued",
      replayed: false,
      reasons: ["bot-detected"]
    });

    const request = new Request("http://localhost/api/referrals/submit", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://preview.sendly.test"
      },
      body: JSON.stringify(validPayload())
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({
      status: "Rejected",
      confirmationStatus: "NotQueued",
      replayed: false,
      reasons: ["bot-detected"]
    });
  });

  it("returns canonical invalid token and failed challenge outcomes", async () => {
    mocks.enforceRequestGuards
      .mockReturnValueOnce({ allowed: true, reasons: [] })
      .mockReturnValueOnce({ allowed: true, reasons: [] })
      .mockReturnValueOnce({ allowed: true, reasons: [] })
      .mockReturnValueOnce({ allowed: true, reasons: [] });
    mocks.submitProspect
      .mockResolvedValueOnce({
        status: "InvalidToken",
        confirmationStatus: "NotQueued",
        replayed: false
      })
      .mockResolvedValueOnce({
        status: "FailedChallenge",
        confirmationStatus: "NotQueued",
        replayed: false
      });

    const invalidTokenRequest = new Request(
      "http://localhost/api/referrals/submit",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://preview.sendly.test"
        },
        body: JSON.stringify(validPayload())
      }
    );
    const failedChallengeRequest = new Request(
      "http://localhost/api/referrals/submit",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://preview.sendly.test"
        },
        body: JSON.stringify(validPayload())
      }
    );

    const invalidTokenResponse = await POST(invalidTokenRequest);
    const invalidTokenBody = await invalidTokenResponse.json();
    const failedChallengeResponse = await POST(failedChallengeRequest);
    const failedChallengeBody = await failedChallengeResponse.json();

    expect(invalidTokenResponse.status).toBe(404);
    expect(invalidTokenBody).toEqual({
      status: "InvalidToken",
      confirmationStatus: "NotQueued",
      replayed: false
    });
    expect(failedChallengeResponse.status).toBe(400);
    expect(failedChallengeBody).toEqual({
      status: "FailedChallenge",
      confirmationStatus: "NotQueued",
      replayed: false
    });
  });

  it("returns an accepted canonical payload for a successful submission", async () => {
    mocks.enforceRequestGuards
      .mockReturnValueOnce({ allowed: true, reasons: [] })
      .mockReturnValueOnce({ allowed: true, reasons: [] });
    mocks.submitProspect.mockResolvedValueOnce({
      status: "Accepted",
      confirmationStatus: "Pending",
      replayed: false
    });

    const request = new Request("http://localhost/api/referrals/submit", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://preview.sendly.test"
      },
      body: JSON.stringify(validPayload())
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(202);
    expect(body).toEqual({
      status: "Accepted",
      confirmationStatus: "Pending",
      replayed: false
    });
  });

  it("maps throttled and duplicate outcomes to non-success statuses", async () => {
    mocks.enforceRequestGuards
      .mockReturnValueOnce({ allowed: true, reasons: [] })
      .mockReturnValueOnce({ allowed: true, reasons: [] })
      .mockReturnValueOnce({ allowed: true, reasons: [] })
      .mockReturnValueOnce({ allowed: true, reasons: [] });
    mocks.submitProspect
      .mockResolvedValueOnce({
        status: "Throttled",
        confirmationStatus: "Suppressed",
        replayed: false
      })
      .mockResolvedValueOnce({
        status: "Duplicate",
        confirmationStatus: "Pending",
        replayed: true
      });

    const throttledRequest = new Request(
      "http://localhost/api/referrals/submit",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://preview.sendly.test"
        },
        body: JSON.stringify(validPayload())
      }
    );
    const duplicateRequest = new Request(
      "http://localhost/api/referrals/submit",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://preview.sendly.test"
        },
        body: JSON.stringify(validPayload())
      }
    );

    const throttledResponse = await POST(throttledRequest);
    const throttledBody = await throttledResponse.json();
    const duplicateResponse = await POST(duplicateRequest);
    const duplicateBody = await duplicateResponse.json();

    expect(throttledResponse.status).toBe(429);
    expect(throttledBody).toEqual({
      status: "Throttled",
      confirmationStatus: "Suppressed",
      replayed: false
    });
    expect(duplicateResponse.status).toBe(409);
    expect(duplicateBody).toEqual({
      status: "Duplicate",
      confirmationStatus: "Pending",
      replayed: true
    });
  });
});
