import { describe, expect, it } from "vitest";
import { redactRequestLog } from "../src/logging/safe-request-log";

describe("redactRequestLog", () => {
  it("keeps only allowlisted runtime log fields", () => {
    const log = redactRequestLog({
      status: "rejected",
      reasons: ["origin-not-allowed"],
      rawBody: "{\"email\":\"ava@example.com\"}",
      adminWorkbookId: "sheet-1",
      signature: "secret",
      sourceIpHash: "ip-hash",
      requestFingerprint: "fp",
      unexpected: "drop-me"
    } as never);

    expect(log).toEqual({
      status: "rejected",
      reasons: ["origin-not-allowed"]
    });
    expect(log).not.toHaveProperty("rawBody");
    expect(log).not.toHaveProperty("adminWorkbookId");
    expect(log).not.toHaveProperty("signature");
    expect(log).not.toHaveProperty("sourceIpHash");
    expect(log).not.toHaveProperty("requestFingerprint");
    expect(log).not.toHaveProperty("unexpected");
  });
});
