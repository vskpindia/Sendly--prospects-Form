import { describe, expect, it } from "vitest";
import { getPublicRuntimeConfig } from "../src/config";
import { buildSubmissionRequestMetadata } from "../src/request-metadata";

describe("runtime config and submission metadata", () => {
  it("reads runtime config from env and keeps no-header metadata distinct for different payloads", () => {
    const snapshot = {
      SENDLY_ALLOWED_ORIGINS: process.env.SENDLY_ALLOWED_ORIGINS,
      SENDLY_MAX_PAYLOAD_BYTES: process.env.SENDLY_MAX_PAYLOAD_BYTES,
      SENDLY_MAX_REQUESTS_PER_CLIENT: process.env.SENDLY_MAX_REQUESTS_PER_CLIENT,
      SENDLY_SIGNING_KEY_ID: process.env.SENDLY_SIGNING_KEY_ID,
      SENDLY_SIGNING_SECRET: process.env.SENDLY_SIGNING_SECRET
    };

    function restoreEnv(name: string, value: string | undefined) {
      if (value === undefined) {
        delete process.env[name];
        return;
      }

      process.env[name] = value;
    }

    try {
      process.env.SENDLY_ALLOWED_ORIGINS =
        "https://one.example, https://two.example";
      process.env.SENDLY_MAX_PAYLOAD_BYTES = "12345";
      process.env.SENDLY_MAX_REQUESTS_PER_CLIENT = "7";
      process.env.SENDLY_SIGNING_KEY_ID = "key-from-env";
      process.env.SENDLY_SIGNING_SECRET = "secret-from-env";

      const config = getPublicRuntimeConfig();
      const first = buildSubmissionRequestMetadata(
        "abc123456789def0",
        {
          name: "Ava Stone",
          email: "ava@example.com",
          phone: "+15551234567",
          mailingAddress: "100 Home St",
          propertyAddress: "1 Main St"
        },
        {}
      );
      const second = buildSubmissionRequestMetadata(
        "abc123456789def0",
        {
          name: "Bea Stone",
          email: "bea@example.com",
          phone: "+15557654321",
          mailingAddress: "200 Home St",
          propertyAddress: "9 Main St"
        },
        {}
      );

      expect(config).toEqual({
        allowedOrigins: ["https://one.example", "https://two.example"],
        maxPayloadBytes: 12345,
        maxRequestsPerClient: 7,
        signingKeyId: "key-from-env",
        signingSecret: "secret-from-env",
        appsScriptUrl: ""
      });
      expect(first.idempotencyKey).not.toBe(second.idempotencyKey);
      expect(first.sourceIpHash).not.toBe(second.sourceIpHash);
      expect(first.requestFingerprint).not.toBe(second.requestFingerprint);
    } finally {
      restoreEnv("SENDLY_ALLOWED_ORIGINS", snapshot.SENDLY_ALLOWED_ORIGINS);
      restoreEnv("SENDLY_MAX_PAYLOAD_BYTES", snapshot.SENDLY_MAX_PAYLOAD_BYTES);
      restoreEnv(
        "SENDLY_MAX_REQUESTS_PER_CLIENT",
        snapshot.SENDLY_MAX_REQUESTS_PER_CLIENT
      );
      restoreEnv("SENDLY_SIGNING_KEY_ID", snapshot.SENDLY_SIGNING_KEY_ID);
      restoreEnv("SENDLY_SIGNING_SECRET", snapshot.SENDLY_SIGNING_SECRET);
    }
  });

  it("fails closed when signing secret is missing outside test mode", () => {
    const snapshot = {
      NODE_ENV: process.env.NODE_ENV,
      SENDLY_SIGNING_SECRET: process.env.SENDLY_SIGNING_SECRET
    };

    try {
      (process.env as any).NODE_ENV = "production";
      delete process.env.SENDLY_SIGNING_SECRET;

      expect(() => getPublicRuntimeConfig()).toThrow(
        "SENDLY_SIGNING_SECRET is required outside test mode."
      );
    } finally {
      if (snapshot.NODE_ENV === undefined) {
        delete (process.env as any).NODE_ENV;
      } else {
        (process.env as any).NODE_ENV = snapshot.NODE_ENV;
      }

      if (snapshot.SENDLY_SIGNING_SECRET === undefined) {
        delete process.env.SENDLY_SIGNING_SECRET;
      } else {
        process.env.SENDLY_SIGNING_SECRET = snapshot.SENDLY_SIGNING_SECRET;
      }
    }
  });
});
