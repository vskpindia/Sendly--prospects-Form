export interface SubmissionPayload {
  referralToken: string;
  challengeToken: string;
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
  return typeof value === "string" ? value : "";
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter(Boolean);
}

export function sanitizeSpreadsheetText(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return "";
  }

  return /^[=+\-@]/.test(trimmed) ? `'${trimmed}` : trimmed;
}

function validatePayload(value: unknown): SafeParseResult<SubmissionPayload> {
  if (!isRecord(value)) {
    return {
      success: false,
      error: { issues: ["Submission payload must be an object."] }
    };
  }

  const parsed: SubmissionPayload = {
    referralToken: asString(value.referralToken).trim(),
    challengeToken: asString(value.challengeToken).trim(),
    name: sanitizeSpreadsheetText(asString(value.name)),
    email: asString(value.email).trim(),
    phone: sanitizeSpreadsheetText(asString(value.phone)),
    mailingAddress: sanitizeSpreadsheetText(asString(value.mailingAddress)),
    propertyAddress: sanitizeSpreadsheetText(asString(value.propertyAddress)),
    isPrimaryPropertyProtest: asString(value.isPrimaryPropertyProtest).trim(),
    additionalProperties: asStringArray(value.additionalProperties).map(
      sanitizeSpreadsheetText
    ),
    submitterRole: asString(value.submitterRole).trim(),
    selfReportedReferral: sanitizeSpreadsheetText(
      asString(value.selfReportedReferral)
    ),
    termsAgreedAt: asString(value.termsAgreedAt).trim()
  };

  const issues: string[] = [];
  if (!parsed.referralToken) {
    issues.push("Referral token is required.");
  }
  if (!parsed.challengeToken) {
    issues.push("Challenge token is required.");
  }
  if (!parsed.name) {
    issues.push("Name is required.");
  }
  if (!parsed.email || !parsed.email.includes("@")) {
    issues.push("A valid email is required.");
  }
  if (!parsed.phone) {
    issues.push("Phone is required.");
  }
  if (!parsed.mailingAddress) {
    issues.push("Mailing address is required.");
  }
  if (!parsed.propertyAddress) {
    issues.push("Property address is required.");
  }
  if (!parsed.submitterRole) {
    issues.push("Submitter role is required.");
  }
  if (!parsed.termsAgreedAt) {
    issues.push("Terms agreement is required.");
  }

  if (issues.length > 0) {
    return {
      success: false,
      error: { issues }
    };
  }

  return {
    success: true,
    data: parsed
  };
}

export const submissionSchema = {
  safeParse(value: unknown) {
    return validatePayload(value);
  }
};
