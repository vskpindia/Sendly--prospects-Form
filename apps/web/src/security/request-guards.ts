import { getPublicRuntimeConfig } from "../config";

const requestCounts = new Map<string, number[]>();
const RATE_LIMIT_WINDOW_MS = 60_000;

export interface RequestGuardInput {
  origin: string | null;
  contentLength: number;
  clientKey: string;
  nowMs?: number;
  actualBodyBytes?: number;
  skipRateLimit?: boolean;
}

export interface RequestGuardResult {
  allowed: boolean;
  reasons: string[];
}

export function enforceRequestGuards(
  input: RequestGuardInput
): RequestGuardResult {
  const config = getPublicRuntimeConfig();
  const reasons: string[] = [];
  const nowMs = input.nowMs ?? Date.now();

  if (!input.origin || !config.allowedOrigins.includes(input.origin)) {
    reasons.push("origin-not-allowed");
  }

  const declaredLength = Number.isFinite(input.contentLength)
    ? input.contentLength
    : undefined;
  const actualLength =
    typeof input.actualBodyBytes === "number" && Number.isFinite(input.actualBodyBytes)
      ? input.actualBodyBytes
      : undefined;

  if (
    (declaredLength !== undefined && declaredLength > config.maxPayloadBytes) ||
    (actualLength !== undefined && actualLength > config.maxPayloadBytes)
  ) {
    reasons.push("payload-too-large");
  }

  for (const [key, timestamps] of requestCounts.entries()) {
    const compacted = timestamps.filter((timestamp) => nowMs - timestamp < RATE_LIMIT_WINDOW_MS);
    if (compacted.length === 0) {
      requestCounts.delete(key);
    } else if (compacted.length !== timestamps.length) {
      requestCounts.set(key, compacted);
    }
  }
  if (!input.skipRateLimit) {
    const requestTimes = requestCounts.get(input.clientKey) ?? [];
    const freshRequestTimes = [...requestTimes, nowMs];
    requestCounts.set(input.clientKey, freshRequestTimes);

    if (freshRequestTimes.length > config.maxRequestsPerClient) {
      reasons.push("rate-limited");
    }
  }

  return {
    allowed: reasons.length === 0,
    reasons
  };
}

export function resetRequestGuardState() {
  requestCounts.clear();
}
