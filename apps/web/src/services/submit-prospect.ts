import { submissionSchema } from "@sendly/shared";
import { getPublicRuntimeConfig } from "../config";
import { signPrivateAppendRequest } from "../internal/private-append-client";
import { buildSubmissionRequestMetadata } from "../request-metadata";
import { isBotSubmission } from "../security/bot-check";
import { verifyFraudChallenge } from "../security/verify-fraud-challenge";

export interface SubmissionRequestContext {
  clientIp?: string | null;
  userAgent?: string | null;
}

export interface SubmitProspectResult {
  status: string;
  replayed: boolean;
  submissionId?: string;
  confirmationStatus?: string;
  reasons?: unknown[];
}

async function fetchWithRetry(
  url: string,
  body: string,
  signal: AbortSignal
): Promise<Response> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal
    });
    if (response.ok || (response.status >= 400 && response.status < 500)) {
      return response;
    }
    // 5xx — retry once
  } catch {
    // Network error — retry once
  }

  // Single retry with the same body (same idempotency key, but the envelope
  // already contains a unique nonce so the retry is distinguishable)
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    signal
  });
}

export async function submitProspect(
  payload: unknown,
  requestContext: SubmissionRequestContext = {}
): Promise<SubmitProspectResult> {
  const parsed = submissionSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      status: "Rejected",
      replayed: false,
      reasons: parsed.error.issues
    };
  }

  if (isBotSubmission((payload as Record<string, string>).website)) {
    return {
      status: "Rejected",
      replayed: false,
      reasons: ["bot-detected"]
    };
  }

  const metadata = buildSubmissionRequestMetadata(
    parsed.data.referralToken,
    parsed.data,
    requestContext
  );

  const challenge = await verifyFraudChallenge({
    provider: "turnstile",
    challengeToken: parsed.data.challengeToken,
    sourceIpHash: metadata.sourceIpHash,
    requestFingerprint: metadata.requestFingerprint
  });
  if (!challenge.ok) {
    return {
      status: "FailedChallenge",
      replayed: false
    };
  }

  const config = getPublicRuntimeConfig();
  if (!config.appsScriptUrl) {
    return {
      status: "ServiceUnavailable",
      replayed: false,
      reasons: ["Apps Script URL not configured"]
    };
  }

  const envelope = await signPrivateAppendRequest({
    payload: {
      referralToken: parsed.data.referralToken,
      name: parsed.data.name,
      email: parsed.data.email,
      phone: parsed.data.phone,
      mailingAddress: parsed.data.mailingAddress,
      propertyAddress: parsed.data.propertyAddress,
      additionalProperties: parsed.data.additionalProperties ?? [],
      isPrimaryPropertyProtest: parsed.data.isPrimaryPropertyProtest ?? "Yes",
      submitterRole: parsed.data.submitterRole,
      selfReportedReferral: parsed.data.selfReportedReferral ?? "",
      termsAgreedAt: parsed.data.termsAgreedAt,
      idempotencyKey: metadata.idempotencyKey,
      sourceIpHash: metadata.sourceIpHash,
      requestFingerprint: metadata.requestFingerprint
    },
    secret: config.signingSecret,
    keyId: config.signingKeyId
  });

  try {
    const response = await fetchWithRetry(
      config.appsScriptUrl,
      JSON.stringify(envelope),
      AbortSignal.timeout(45000) // Increased to 45 seconds to accommodate Google Apps Script potential delays
    );

    const result = (await response.json()) as Record<string, unknown>;

    if (result.ok === true && result.submissionId) {
      return {
        status: "Accepted",
        replayed: Boolean(result.replayed),
        submissionId: String(result.submissionId)
      };
    }

    if (result.code === "duplicate" || result.code === "throttled") {
      return {
        status: "Duplicate",
        replayed: false
      };
    }

    if (result.code === "invalid_token") {
      return {
        status: "InvalidToken",
        replayed: false
      };
    }

    return {
      status: "ServiceUnavailable",
      replayed: false,
      reasons: [result.error || "Unexpected response from backend"]
    };
  } catch (error) {
    console.error("=== SUBMISSION FETCH ERROR ===", error);
    return {
      status: "ServiceUnavailable",
      replayed: false,
      reasons: [`Unable to reach submission service: ${error instanceof Error ? error.message : String(error)}`]
    };
  }
}
