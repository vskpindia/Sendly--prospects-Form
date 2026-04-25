import { describe, expect, it } from "vitest";
import { fraudSignalSchema } from "../src/fraud-contract";

describe("fraudSignalSchema", () => {
  it("accepts a provider-neutral challenge payload", () => {
    const result = fraudSignalSchema.safeParse({
      provider: "turnstile",
      challengeToken: "token-1",
      sourceIpHash: "ip-1",
      requestFingerprint: "fp-1"
    });

    expect(result.success).toBe(true);
  });
});
