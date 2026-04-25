export interface RequestMetadata {
  referralToken: string;
  renderedAt: string;
}

export function buildRequestMetadata(referralToken: string): RequestMetadata {
  return {
    referralToken,
    renderedAt: new Date().toISOString()
  };
}

export interface SubmissionRequestContext {
  clientIp?: string | null;
  userAgent?: string | null;
}

export interface SubmissionRequestSignal {
  name: string;
  email: string;
  phone: string;
  mailingAddress: string;
  propertyAddress: string;
}

export interface SubmissionRequestMetadata {
  sourceIpHash: string;
  requestFingerprint: string;
  idempotencyKey: string;
}

function hashContextValue(value: string): string {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }

  return hash.toString(16).padStart(8, "0");
}

function hashSubmissionSignal(signal: SubmissionRequestSignal): string {
  return hashContextValue(
    [
      signal.name,
      signal.email,
      signal.phone,
      signal.mailingAddress,
      signal.propertyAddress
    ].join("|")
  );
}

function deriveContextHash(
  value: string | null | undefined,
  payloadHash: string,
  label: string
): string {
  const trimmed = value?.trim();
  if (!trimmed) {
    return hashContextValue(`${label}:${payloadHash}`);
  }

  return hashContextValue(`${label}:${trimmed}`);
}

export function buildSubmissionRequestMetadata(
  referralToken: string,
  submission: SubmissionRequestSignal,
  context: SubmissionRequestContext = {}
): SubmissionRequestMetadata {
  const payloadHash = hashSubmissionSignal(submission);
  const sourceIpHash = deriveContextHash(context.clientIp, payloadHash, "ip");
  const requestFingerprint = deriveContextHash(
    context.userAgent,
    payloadHash,
    "ua"
  );

  return {
    sourceIpHash,
    requestFingerprint,
    idempotencyKey: `${referralToken}:${payloadHash}:${sourceIpHash}:${requestFingerprint}`
  };
}
