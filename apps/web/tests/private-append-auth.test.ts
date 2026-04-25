import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { signPrivateAppendRequest } from "../src/internal/private-append-client";

describe("signPrivateAppendRequest", () => {
  const testPayload = { referralToken: "abc123456789def0", name: "Ava Stone" };
  const testSecret = "test-secret";
  const testKeyId = "web-v1";

  it("returns an envelope with timestamp, nonce, keyId, signature, and payload", async () => {
    const envelope = await signPrivateAppendRequest({
      payload: testPayload,
      secret: testSecret,
      keyId: testKeyId
    });

    expect(envelope).toHaveProperty("timestamp");
    expect(envelope).toHaveProperty("nonce");
    expect(envelope).toHaveProperty("keyId", testKeyId);
    expect(envelope).toHaveProperty("signature");
    expect(envelope).toHaveProperty("payload", testPayload);

    // Must NOT have the old headers/body shape
    expect(envelope).not.toHaveProperty("headers");
    expect(envelope).not.toHaveProperty("body");
  });

  it("produces a signature covering timestamp.nonce.JSON.stringify(payload)", async () => {
    const envelope = await signPrivateAppendRequest({
      payload: testPayload,
      secret: testSecret,
      keyId: testKeyId
    });

    const expected = createHmac("sha256", testSecret)
      .update(`${envelope.timestamp}.${envelope.nonce}.${JSON.stringify(testPayload)}`)
      .digest("hex");

    expect(envelope.signature).toBe(expected);
  });

  it("generates a UUID v4 nonce", async () => {
    const envelope = await signPrivateAppendRequest({
      payload: testPayload,
      secret: testSecret,
      keyId: testKeyId
    });

    // UUID v4 format: xxxxxxxx-xxxx-4xxx-[89ab]xxx-xxxxxxxxxxxx
    expect(envelope.nonce).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    );
  });

  it("cross-verifies against the doPost envelope verification logic", async () => {
    const secret = "sendly-phase-c-test-secret";
    const payload = {
      referralToken: "VALIDTOKEN123456",
      idempotencyKey: "idem-cross-001",
      name: "Cross Check",
      email: "cross@example.com"
    };

    const envelope = await signPrivateAppendRequest({
      payload,
      secret,
      keyId: "current"
    });

    // Reproduce what computeEnvelopeSignature_ does in Code.js
    const signedPayload =
      String(envelope.timestamp) +
      "." +
      String(envelope.nonce) +
      "." +
      JSON.stringify(payload);
    const expected = createHmac("sha256", secret)
      .update(signedPayload)
      .digest("hex");

    expect(envelope.signature).toBe(expected);
    expect(envelope.keyId).toBe("current");
    expect(envelope.payload).toEqual(payload);
  });
});
