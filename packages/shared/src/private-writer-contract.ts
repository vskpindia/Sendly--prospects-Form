export type PrivateWriterStatus =
  | "Accepted"
  | "Duplicate"
  | "Throttled"
  | "InvalidToken"
  | "FailedChallenge"
  | "Rejected";

export type ConfirmationStatus = "Pending" | "Suppressed" | "NotQueued";

export interface PrivateWriterProspectFields {
  name: string;
  email: string;
  phone: string;
  mailingAddress: string;
  propertyAddress: string;
  isPrimaryPropertyProtest: string;
  additionalProperties: string[];
  submitterRole: string;
  selfReportedReferral: string;
  termsAgreedAt: string;
}

export interface PrivateWriterRequest {
  referralToken: string;
  challengeToken: string;
  idempotencyKey: string;
  sourceIpHash: string;
  requestFingerprint: string;
  deviceSignature?: string;
  referrerName?: string;
  referrerId?: string;
  name: string;
  email: string;
  phone: string;
  mailingAddress: string;
  propertyAddress: string;
  isPrimaryPropertyProtest: string;
  additionalProperties: string[];
  submitterRole: string;
  selfReportedReferral: string;
  termsAgreedAt: string;
}

export interface PrivateWriterResponse {
  status: PrivateWriterStatus;
  replayed: boolean;
  confirmationStatus: ConfirmationStatus;
  submissionId?: string;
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

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter(Boolean);
}

function validateRequest(value: unknown): SafeParseResult<PrivateWriterRequest> {
  if (!isRecord(value)) {
    return {
      success: false,
      error: { issues: ["Private writer request must be an object."] }
    };
  }

  const data: PrivateWriterRequest = {
    referralToken: asString(value.referralToken),
    challengeToken: asString(value.challengeToken),
    idempotencyKey: asString(value.idempotencyKey),
    sourceIpHash: asString(value.sourceIpHash),
    requestFingerprint: asString(value.requestFingerprint),
    deviceSignature: asString(value.deviceSignature) || undefined,
    referrerName: asString(value.referrerName) || undefined,
    referrerId: asString(value.referrerId) || undefined,
    name: asString(value.name),
    email: asString(value.email),
    phone: asString(value.phone),
    mailingAddress: asString(value.mailingAddress),
    propertyAddress: asString(value.propertyAddress),
    isPrimaryPropertyProtest: asString(value.isPrimaryPropertyProtest),
    additionalProperties: asStringArray(value.additionalProperties),
    submitterRole: asString(value.submitterRole),
    selfReportedReferral: asString(value.selfReportedReferral),
    termsAgreedAt: asString(value.termsAgreedAt)
  };

  const issues: string[] = [];
  if (!data.referralToken) issues.push("Referral token is required.");
  if (!data.challengeToken) issues.push("Challenge token is required.");
  if (!data.idempotencyKey) issues.push("Idempotency key is required.");
  if (!data.sourceIpHash) issues.push("Source IP hash is required.");
  if (!data.requestFingerprint) issues.push("Request fingerprint is required.");
  if (!data.name) issues.push("Name is required.");
  if (!data.email) issues.push("Email is required.");
  if (!data.phone) issues.push("Phone is required.");
  if (!data.mailingAddress) issues.push("Mailing address is required.");
  if (!data.propertyAddress) issues.push("Property address is required.");
  if (!data.submitterRole) issues.push("Submitter role is required.");
  if (!data.termsAgreedAt) issues.push("Terms agreement is required.");

  if (issues.length > 0) {
    return {
      success: false,
      error: { issues }
    };
  }

  return {
    success: true,
    data
  };
}

function validateResponse(value: unknown): SafeParseResult<PrivateWriterResponse> {
  if (!isRecord(value)) {
    return {
      success: false,
      error: { issues: ["Private writer response must be an object."] }
    };
  }

  const data: PrivateWriterResponse = {
    status: asString(value.status) as PrivateWriterStatus,
    replayed: Boolean(value.replayed),
    confirmationStatus: asString(value.confirmationStatus) as ConfirmationStatus,
    submissionId: asString(value.submissionId) || undefined
  };

  const issues: string[] = [];
  if (
    ![
      "Accepted",
      "Duplicate",
      "Throttled",
      "InvalidToken",
      "FailedChallenge",
      "Rejected"
    ].includes(data.status)
  ) {
    issues.push("Status must be a supported private writer status.");
  }
  if (!["Pending", "Suppressed", "NotQueued"].includes(data.confirmationStatus)) {
    issues.push("Confirmation status must be supported.");
  }
  if (data.status === "Accepted" && !data.submissionId) {
    issues.push("Accepted responses must include a submission ID.");
  }

  if (issues.length > 0) {
    return {
      success: false,
      error: { issues }
    };
  }

  return {
    success: true,
    data
  };
}

export const privateWriterRequestSchema = {
  safeParse(value: unknown) {
    return validateRequest(value);
  }
};

export const privateWriterResponseSchema = {
  safeParse(value: unknown) {
    return validateResponse(value);
  }
};
