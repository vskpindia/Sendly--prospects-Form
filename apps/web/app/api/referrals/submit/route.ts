import { redactRequestLog } from "../../../../src/logging/safe-request-log";
import { enforceRequestGuards } from "../../../../src/security/request-guards";
import { submitProspect } from "../../../../src/services/submit-prospect";

const GENERIC_FAILURE_RESPONSE = {
  status: "Rejected",
  confirmationStatus: "NotQueued",
  replayed: false,
  reasons: ["submission-failed"]
} as const;

function canonicalRejectedResponse(reasons: string[]) {
  return {
    status: "Rejected",
    confirmationStatus: "NotQueued",
    replayed: false,
    reasons
  };
}

function logRouteOutcome(payload: Record<string, unknown>) {
  console.log("[sendly:submit]", redactRequestLog(payload));
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const clientKey = request.headers.get("x-forwarded-for") ?? "local";
  const contentLengthHeader = request.headers.get("content-length");
  const declaredLength = Number.parseInt(contentLengthHeader ?? "", 10);

  if (Number.isFinite(declaredLength)) {
    const preReadGuardResult = enforceRequestGuards({
      origin,
      contentLength: declaredLength,
      clientKey,
      skipRateLimit: true
    });

    if (!preReadGuardResult.allowed) {
      const responseBody = canonicalRejectedResponse(preReadGuardResult.reasons);
      logRouteOutcome(responseBody);
      return Response.json(responseBody, { status: 400 });
    }
  }

  const rawBody = await request.text();
  const postReadGuardResult = enforceRequestGuards({
    origin,
    contentLength: Number.isFinite(declaredLength)
      ? declaredLength
      : Number.NaN,
    clientKey,
    actualBodyBytes: Buffer.byteLength(rawBody, "utf8")
  });

  if (!postReadGuardResult.allowed) {
    const responseBody = canonicalRejectedResponse(postReadGuardResult.reasons);
    logRouteOutcome(responseBody);
    return Response.json(responseBody, { status: 400 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    const responseBody = canonicalRejectedResponse(["invalid-json"]);
    logRouteOutcome(responseBody);
    return Response.json(responseBody, { status: 400 });
  }

  try {
    const result = await submitProspect(payload, {
      clientIp: request.headers.get("x-forwarded-for"),
      userAgent: request.headers.get("user-agent")
    });

    if (result.status === "InvalidToken") {
      logRouteOutcome(result);
      return Response.json(result, { status: 404 });
    }

    if (result.status === "FailedChallenge") {
      logRouteOutcome(result);
      return Response.json(result, { status: 400 });
    }

    if (result.status === "Throttled") {
      logRouteOutcome(result);
      return Response.json(result, { status: 429 });
    }

    if (result.status === "Duplicate") {
      logRouteOutcome(result);
      return Response.json(result, { status: 409 });
    }

    if (result.status === "Rejected") {
      const responseBody = canonicalRejectedResponse(
        result.reasons ?? ["submission-rejected"]
      );
      logRouteOutcome(responseBody);
      return Response.json(responseBody, { status: 400 });
    }

    logRouteOutcome(result);
    return Response.json(result, { status: 202 });
  } catch (error) {
    console.error("Unhandled error during submitProspect:", error);
    logRouteOutcome(GENERIC_FAILURE_RESPONSE);
    return Response.json(GENERIC_FAILURE_RESPONSE, { status: 500 });
  }
}
