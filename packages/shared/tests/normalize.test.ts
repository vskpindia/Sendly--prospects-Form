import { describe, expect, it } from "vitest";
import {
  buildHouseholdKey,
  normalizeAddress,
  normalizeEmail,
  normalizePhone
} from "../src/normalize";

describe("normalize helpers", () => {
  it("normalizes email, phone, address, and household keys for duplicate checks", () => {
    expect(normalizeEmail("  AVA@Example.com ")).toBe("ava@example.com");
    expect(normalizePhone("+1 (555) 123-4567")).toBe("+15551234567");
    expect(normalizeAddress("  1 Main St., Apt 2 ")).toBe("1 main st apt 2");
    expect(
      buildHouseholdKey({
        normalizedAddress: "1 main st apt 2",
        normalizedPhone: "+15551234567"
      })
    ).toBe("1 main st apt 2|+15551234567");
  });
});
