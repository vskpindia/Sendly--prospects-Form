/**
 * Live E2E — HMAC Envelope Builder
 *
 * Constructs and signs envelopes that match the GAS `verifySignedEnvelope_`
 * contract so raw-node tests can POST directly to the deployed GAS endpoint
 * without going through the Next.js web app.
 *
 * Signing algorithm:  HMAC-SHA256
 * Signed payload:     `${timestamp}.${nonce}.${JSON.stringify(payload)}`
 * Output:             lowercase hex string
 *
 * @see 0408/Code.js computeEnvelopeSignature_
 */

import { createHmac, randomUUID } from "node:crypto";

export interface ProspectPayload {
  referralToken: string;
  name: string;
  email: string;
  phone: string;
  propertyAddress: string;
  mailingAddress?: string;
  submitterRole?: string;
  isPrimaryPropertyProtest?: string;
  comments?: string;
  idempotencyKey?: string;
  sourceIpHash?: string;
  requestFingerprint?: string;
  selfReportedReferral?: string;
  additionalProperties?: string[];
  termsAgreedAt?: string;
  _dryRun?: boolean;
}

export interface SignedEnvelope {
  timestamp: string;
  nonce: string;
  signature: string;
  keyId: string;
  payload: ProspectPayload;
}

export interface EnvelopeOptions {
  secret?: string;
  timestampOffsetMs?: number; // shift the timestamp (for skew tests)
  nonce?: string; // override (for replay tests)
}

const DEFAULT_SECRET =
  process.env.SENDLY_SIGNING_SECRET ?? "test-secret";

const DEFAULT_KEY_ID =
  process.env.SENDLY_SIGNING_KEY_ID ?? "current";

/**
 * Compute HMAC-SHA256 hex signature identical to the GAS implementation.
 * GAS uses `Utilities.computeHmacSha256Signature` which signs with the key
 * as a UTF-8 byte string and returns signed bytes that may include negatives
 * (Java byte semantics). The normalisation loop in GAS handles that. In Node
 * the output is already unsigned, so the hex output matches directly.
 */
function signEnvelope(
  timestamp: string,
  nonce: string,
  payload: ProspectPayload,
  secret: string
): string {
  const signedPayload = `${timestamp}.${nonce}.${JSON.stringify(payload)}`;
  return createHmac("sha256", secret).update(signedPayload).digest("hex");
}

export function buildEnvelope(
  payload: ProspectPayload,
  opts: EnvelopeOptions = {}
): SignedEnvelope {
  const secret = opts.secret ?? DEFAULT_SECRET;
  const now = Date.now() + (opts.timestampOffsetMs ?? 0);
  const timestamp = new Date(now).toISOString();
  const nonce = opts.nonce ?? randomUUID();
  const signature = signEnvelope(timestamp, nonce, payload, secret);

  return {
    timestamp,
    nonce,
    signature,
    keyId: DEFAULT_KEY_ID,
    payload,
  };
}

/** Build a minimal valid payload with randomised email/phone per invocation. */
export function buildProspectPayload(
  referralToken: string,
  overrides: Partial<ProspectPayload> = {}
): ProspectPayload {
  const suffix = `${Date.now()}${Math.floor(Math.random() * 9999)}`;
  const phoneTail = suffix.slice(-7).padStart(7, "0");

  return {
    referralToken,
    name: "Live Envelope Test",
    email: `live.envelope.${suffix}@example.com`,
    phone: `+1555${phoneTail}`,
    propertyAddress: "999 Envelope Test Ave",
    mailingAddress: "999 Envelope Test Ave",
    submitterRole: "Property Owner",
    isPrimaryPropertyProtest: "Yes",
    termsAgreedAt: new Date().toISOString(),
    idempotencyKey: `ide-${randomUUID()}`,
    ...overrides,
  };
}

const GAS_URL =
  process.env.SENDLY_APPS_SCRIPT_URL ??
  "https://script.google.com/macros/s/AKfycbxPiPxfH_66CGVAV7jqqPrb-HZRK6nYSNm4o2_4vQi7zXnFgjVt5b7eNtzHqELZSYsZ/exec";

/**
 * POST a signed envelope to the GAS doPost endpoint and return the parsed JSON.
 * Each call creates a fresh AbortController so the 20s timeout is per-request.
 */
export async function postEnvelope(
  envelope: SignedEnvelope,
  timeoutMs = 20_000
): Promise<Record<string, unknown>> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);

  try {
    const res = await fetch(GAS_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(envelope),
      signal: ac.signal,
    });
    const text = await res.text();
    try {
      return JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new Error(`GAS returned non-JSON (${res.status}): ${text.slice(0, 300)}`);
    }
  } finally {
    clearTimeout(timer);
  }
}

/** Convenience: build + POST in one call. */
export async function submitEnvelope(
  payload: ProspectPayload,
  opts: EnvelopeOptions = {}
): Promise<Record<string, unknown>> {
  return postEnvelope(buildEnvelope(payload, opts));
}
