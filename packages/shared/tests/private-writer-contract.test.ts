import { describe, expect, it } from "vitest";
import {
  privateWriterRequestSchema,
  privateWriterResponseSchema
} from "../src/private-writer-contract";

describe("privateWriter contracts", () => {
  it("validates request and response payloads for the private writer seam", () => {
    const request = privateWriterRequestSchema.safeParse({
      referralToken: "abc123456789def0",
      challengeToken: "challenge-token",
      idempotencyKey: "k1",
      sourceIpHash: "ip-1",
      requestFingerprint: "fp-1",
      firstName: "Ava",
      lastName: "Stone",
      email: "ava@example.com",
      phone: "+15551234567",
      propertyAddress: "1 Main St",
      comments: "Need a quote"
    });
    const response = privateWriterResponseSchema.safeParse({
      status: "Accepted",
      replayed: false,
      confirmationStatus: "Pending",
      submissionId: "submission-0001"
    });

    expect(request.success).toBe(true);
    expect(response.success).toBe(true);
    if (request.success) {
      expect(request.data).toMatchObject({
        firstName: "Ava",
        lastName: "Stone",
        email: "ava@example.com",
        phone: "+15551234567",
        propertyAddress: "1 Main St",
        comments: "Need a quote"
      });
    }
  });

  it("requires a submission ID for accepted responses", () => {
    const response = privateWriterResponseSchema.safeParse({
      status: "Accepted",
      replayed: false,
      confirmationStatus: "Pending"
    });

    expect(response.success).toBe(false);
  });
});
