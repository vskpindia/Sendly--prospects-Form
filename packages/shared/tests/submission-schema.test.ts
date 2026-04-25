import { describe, expect, it } from "vitest";
import {
  sanitizeSpreadsheetText,
  submissionSchema
} from "../src/submission-schema";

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

describe("submissionSchema", () => {
  it("accepts a fully valid payload", () => {
    const result = submissionSchema.safeParse(validPayload());
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.name).toBe("Ava Stone");
      expect(result.data.submitterRole).toBe("Property Owner");
    }
  });

  // --- Required field rejections (one at a time) ---

  it("rejects a missing referral token", () => {
    const result = submissionSchema.safeParse(
      validPayload({ referralToken: "" })
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toContain("Referral token is required.");
    }
  });

  it("rejects a missing challenge token", () => {
    const result = submissionSchema.safeParse(
      validPayload({ challengeToken: "" })
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toContain("Challenge token is required.");
    }
  });

  it("rejects a missing name", () => {
    const result = submissionSchema.safeParse(
      validPayload({ name: "" })
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toContain("Name is required.");
    }
  });

  it("rejects a missing email", () => {
    const result = submissionSchema.safeParse(validPayload({ email: "" }));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toContain("A valid email is required.");
    }
  });

  it("rejects an email without an @ sign", () => {
    const result = submissionSchema.safeParse(
      validPayload({ email: "not-an-email" })
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toContain("A valid email is required.");
    }
  });

  it("rejects a missing phone number", () => {
    const result = submissionSchema.safeParse(validPayload({ phone: "" }));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toContain("Phone is required.");
    }
  });

  it("rejects a missing mailing address", () => {
    const result = submissionSchema.safeParse(
      validPayload({ mailingAddress: "" })
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toContain("Mailing address is required.");
    }
  });

  it("rejects a missing property address", () => {
    const result = submissionSchema.safeParse(
      validPayload({ propertyAddress: "" })
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toContain("Property address is required.");
    }
  });

  it("rejects a missing submitter role", () => {
    const result = submissionSchema.safeParse(
      validPayload({ submitterRole: "" })
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toContain("Submitter role is required.");
    }
  });

  it("rejects a missing terms agreement", () => {
    const result = submissionSchema.safeParse(
      validPayload({ termsAgreedAt: "" })
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toContain("Terms agreement is required.");
    }
  });

  // --- Multiple issues at once ---

  it("collects all issues when multiple required fields are missing", () => {
    const result = submissionSchema.safeParse({
      referralToken: "",
      challengeToken: "",
      name: "",
      email: "",
      phone: "",
      mailingAddress: "",
      propertyAddress: "",
      submitterRole: "",
      termsAgreedAt: ""
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.length).toBeGreaterThanOrEqual(9);
      expect(result.error.issues).toContain("Referral token is required.");
      expect(result.error.issues).toContain("Challenge token is required.");
      expect(result.error.issues).toContain("Name is required.");
      expect(result.error.issues).toContain("A valid email is required.");
      expect(result.error.issues).toContain("Phone is required.");
      expect(result.error.issues).toContain("Mailing address is required.");
      expect(result.error.issues).toContain("Property address is required.");
      expect(result.error.issues).toContain("Submitter role is required.");
      expect(result.error.issues).toContain("Terms agreement is required.");
    }
  });

  // --- Non-object inputs ---

  it("rejects null input", () => {
    const result = submissionSchema.safeParse(null);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toContain(
        "Submission payload must be an object."
      );
    }
  });

  it("rejects a string input", () => {
    const result = submissionSchema.safeParse("hello");
    expect(result.success).toBe(false);
  });

  it("rejects undefined input", () => {
    const result = submissionSchema.safeParse(undefined);
    expect(result.success).toBe(false);
  });

  // --- Type coercion / non-string field values ---

  it("coerces non-string field values to empty strings", () => {
    const result = submissionSchema.safeParse(
      validPayload({ name: 12345, email: true })
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toContain("Name is required.");
      expect(result.error.issues).toContain("A valid email is required.");
    }
  });

  // --- Whitespace-only values ---

  it("rejects whitespace-only values as effectively empty", () => {
    const result = submissionSchema.safeParse(
      validPayload({ name: "   ", propertyAddress: "\t\n" })
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toContain("Name is required.");
      expect(result.error.issues).toContain("Property address is required.");
    }
  });
});

describe("sanitizeSpreadsheetText", () => {
  it("prefixes formula-like strings with a single quote", () => {
    expect(sanitizeSpreadsheetText("=2+2")).toBe("'=2+2");
    expect(sanitizeSpreadsheetText("+cmd")).toBe("'+cmd");
    expect(sanitizeSpreadsheetText("-DROP TABLE")).toBe("'-DROP TABLE");
    expect(sanitizeSpreadsheetText("@SUM(A1)")).toBe("'@SUM(A1)");
  });

  it("leaves normal text untouched", () => {
    expect(sanitizeSpreadsheetText("Ava Stone")).toBe("Ava Stone");
    expect(sanitizeSpreadsheetText("123 Main St")).toBe("123 Main St");
  });

  it("returns empty string for whitespace-only input", () => {
    expect(sanitizeSpreadsheetText("")).toBe("");
    expect(sanitizeSpreadsheetText("   ")).toBe("");
  });

  it("trims leading/trailing whitespace before checking for formulas", () => {
    expect(sanitizeSpreadsheetText("  =cmd  ")).toBe("'=cmd");
  });
});
