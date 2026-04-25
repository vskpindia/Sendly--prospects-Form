import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createAppsScriptHarness } from "./helpers/apps-script-harness";

function loadEnvelopeVectors() {
  return JSON.parse(
    readFileSync(resolve(process.cwd(), "tests/fixtures/envelope-vectors.json"), "utf8")
  ) as {
    keyId: string;
    secret: string;
    basePayload: Record<string, unknown>;
    validNonce: string;
  };
}

function appendReferrerWithToken(
  harness: ReturnType<typeof createAppsScriptHarness>,
  client: ReturnType<ReturnType<typeof createAppsScriptHarness>["bootstrapClient"]>,
  token: string
) {
  harness.workbooks.get(client.masterDataId)!.getSheetByName("Referrers")!.appendRow([
    "CUST-001",
    "Ava",
    "Stone",
    "ava@example.com",
    "5551234567",
    "Standard Customers",
    "1 Main St",
    token,
    "SECURE-001",
    `https://referrals.example.com/?ref=${token}`,
    "https://drive.test/file/qr-001",
    true,
    true,
    false,
    "Active",
    0,
    0,
    0
  ]);
}

function appendTokenIndex(
  harness: ReturnType<typeof createAppsScriptHarness>,
  client: ReturnType<ReturnType<typeof createAppsScriptHarness>["bootstrapClient"]>,
  token: string
) {
  harness.workbooks.get(client.registryId)!.getSheetByName("Token Index")!.appendRow([
    token,
    client.clientId,
    client.masterDataId
  ]);
}

function createEnvelope(
  secret: string,
  envelope: {
    timestamp: string;
    nonce: string;
    keyId: string;
    payload: Record<string, unknown>;
  }
) {
  const signature = createHmac("sha256", secret)
    .update(`${envelope.timestamp}.${envelope.nonce}.${JSON.stringify(envelope.payload)}`)
    .digest("hex");

  return {
    ...envelope,
    signature
  };
}

function invokeDoPost(
  harness: ReturnType<typeof createAppsScriptHarness>,
  envelope: Record<string, unknown>
) {
  const response = harness.call("doPost", {
    postData: {
      contents: JSON.stringify(envelope)
    }
  }) as {
    getContent?: () => string;
    getMimeType?: () => string;
    content?: string;
  };

  const content =
    typeof response.getContent === "function" ? response.getContent() : String(response.content);
  const mimeType = typeof response.getMimeType === "function" ? response.getMimeType() : null;

  return {
    raw: response,
    mimeType,
    body: JSON.parse(content) as Record<string, unknown>
  };
}

describe("0408 doPost", () => {
  it("accepts a valid signed envelope, writes one submission, and sends one confirmation email", () => {
    const vectors = loadEnvelopeVectors();
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    appendReferrerWithToken(harness, client, String(vectors.basePayload.referralToken));
    appendTokenIndex(harness, client, String(vectors.basePayload.referralToken));
    harness.setScriptProperty("SENDLY_SIGNING_SECRET", vectors.secret);
    harness.setScriptProperty("ENVIRONMENT", "sandbox");
    harness.setUuidSequence(["00000003-aaaa-bbbb-cccc-000000000003"]);

    const envelope = createEnvelope(vectors.secret, {
      timestamp: new Date().toISOString(),
      nonce: vectors.validNonce,
      keyId: vectors.keyId,
      payload: {
        ...vectors.basePayload,
        idempotencyKey: "idem-valid-001"
      }
    });

    const response = invokeDoPost(harness, envelope);

    expect(response.mimeType).toBe("application/json");
    expect(response.body).toMatchObject({
      ok: true,
      submissionId: "SUB-00000003",
      replayed: false
    });
    expect(harness.sentEmails).toHaveLength(1);
    expect(harness.getSheetValues(client.masterDataId, "Prospects")).toHaveLength(4);
  });

  it("replays the same idempotency key with the original submission id and does not resend confirmation", () => {
    const vectors = loadEnvelopeVectors();
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    appendReferrerWithToken(harness, client, String(vectors.basePayload.referralToken));
    appendTokenIndex(harness, client, String(vectors.basePayload.referralToken));
    harness.setScriptProperty("SENDLY_SIGNING_SECRET", vectors.secret);
    harness.setScriptProperty("ENVIRONMENT", "sandbox");
    harness.setUuidSequence(["00000004-aaaa-bbbb-cccc-000000000004"]);

    const payload = {
      ...vectors.basePayload,
      idempotencyKey: "idem-replay-001"
    };
    const first = invokeDoPost(
      harness,
      createEnvelope(vectors.secret, {
        timestamp: new Date().toISOString(),
        nonce: "nonce-replay-001",
        keyId: vectors.keyId,
        payload
      })
    );
    const second = invokeDoPost(
      harness,
      createEnvelope(vectors.secret, {
        timestamp: new Date().toISOString(),
        nonce: "nonce-replay-002",
        keyId: vectors.keyId,
        payload
      })
    );

    expect(first.body).toMatchObject({
      ok: true,
      submissionId: "SUB-00000004",
      replayed: false
    });
    expect(second.body).toEqual({
      ok: true,
      submissionId: "SUB-00000004",
      replayed: true
    });
    expect(harness.sentEmails).toHaveLength(1);
    expect(harness.getSheetValues(client.masterDataId, "Prospects")).toHaveLength(4);
  });

  it("rejects invalid signatures with the strict unauthorized envelope", () => {
    const vectors = loadEnvelopeVectors();
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    appendReferrerWithToken(harness, client, String(vectors.basePayload.referralToken));
    appendTokenIndex(harness, client, String(vectors.basePayload.referralToken));
    harness.setScriptProperty("SENDLY_SIGNING_SECRET", vectors.secret);
    harness.setScriptProperty("ENVIRONMENT", "sandbox");

    const response = invokeDoPost(harness, {
      timestamp: new Date().toISOString(),
      nonce: vectors.validNonce,
      keyId: vectors.keyId,
      signature: "deadbeef",
      payload: vectors.basePayload
    });

    expect(response.body).toEqual({
      ok: false,
      code: "unauthorized",
      error: expect.any(String)
    });
    expect(harness.sentEmails).toHaveLength(0);
    expect(harness.getSheetValues(client.masterDataId, "Prospects")).toHaveLength(1);
  });

  it("rejects stale timestamps before attempting a write", () => {
    const vectors = loadEnvelopeVectors();
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    appendReferrerWithToken(harness, client, String(vectors.basePayload.referralToken));
    appendTokenIndex(harness, client, String(vectors.basePayload.referralToken));
    harness.setScriptProperty("SENDLY_SIGNING_SECRET", vectors.secret);
    harness.setScriptProperty("ENVIRONMENT", "sandbox");

    const response = invokeDoPost(
      harness,
      createEnvelope(vectors.secret, {
        timestamp: "2000-01-01T00:00:00.000Z",
        nonce: "nonce-skew-001",
        keyId: vectors.keyId,
        payload: vectors.basePayload
      })
    );

    expect(response.body).toEqual({
      ok: false,
      code: "unauthorized",
      error: expect.any(String)
    });
    expect(harness.getSheetValues(client.masterDataId, "Prospects")).toHaveLength(1);
  });

  it("rejects replayed nonces inside the cache window", () => {
    const vectors = loadEnvelopeVectors();
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    appendReferrerWithToken(harness, client, String(vectors.basePayload.referralToken));
    appendTokenIndex(harness, client, String(vectors.basePayload.referralToken));
    harness.setScriptProperty("SENDLY_SIGNING_SECRET", vectors.secret);
    harness.setScriptProperty("ENVIRONMENT", "sandbox");

    const envelope = createEnvelope(vectors.secret, {
      timestamp: new Date().toISOString(),
      nonce: "nonce-reuse-001",
      keyId: vectors.keyId,
      payload: {
        ...vectors.basePayload,
        idempotencyKey: "idem-nonce-001"
      }
    });

    const first = invokeDoPost(harness, envelope);
    const second = invokeDoPost(harness, envelope);

    expect(first.body).toMatchObject({ ok: true, replayed: false });
    expect(second.body).toEqual({
      ok: false,
      code: "unauthorized",
      error: expect.any(String)
    });
  });

  it("supports dry-run requests without writing or sending confirmation", () => {
    const vectors = loadEnvelopeVectors();
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    appendReferrerWithToken(harness, client, String(vectors.basePayload.referralToken));
    appendTokenIndex(harness, client, String(vectors.basePayload.referralToken));
    harness.setScriptProperty("SENDLY_SIGNING_SECRET", vectors.secret);
    harness.setScriptProperty("ENVIRONMENT", "sandbox");

    const response = invokeDoPost(
      harness,
      createEnvelope(vectors.secret, {
        timestamp: new Date().toISOString(),
        nonce: "nonce-dryrun-001",
        keyId: vectors.keyId,
        payload: {
          ...vectors.basePayload,
          idempotencyKey: "idem-dryrun-001",
          _dryRun: true
        }
      })
    );

    expect(response.body).toEqual({
      ok: true,
      submissionId: expect.stringMatching(/^SUB-/),
      replayed: false
    });
    expect(harness.sentEmails).toHaveLength(0);
    expect(harness.getSheetValues(client.masterDataId, "Prospects")).toHaveLength(1);
  });

  it("does not cache the nonce when the lock cannot be acquired (nonce check runs inside lock)", () => {
    const vectors = loadEnvelopeVectors();
    const harness = createAppsScriptHarness();
    const client = harness.bootstrapClient();

    appendReferrerWithToken(harness, client, String(vectors.basePayload.referralToken));
    appendTokenIndex(harness, client, String(vectors.basePayload.referralToken));
    harness.setScriptProperty("SENDLY_SIGNING_SECRET", vectors.secret);
    harness.setScriptProperty("ENVIRONMENT", "sandbox");

    // Force the first lock attempt to fail
    harness.setLockFailureCount(1);

    const envelope = createEnvelope(vectors.secret, {
      timestamp: new Date().toISOString(),
      nonce: "nonce-lock-fail-001",
      keyId: vectors.keyId,
      payload: {
        ...vectors.basePayload,
        idempotencyKey: "idem-lock-fail-001"
      }
    });

    const failedResponse = invokeDoPost(harness, envelope);
    expect(failedResponse.body).toEqual({
      ok: false,
      code: "internal",
      error: expect.stringContaining("lock")
    });

    // Now retry — the nonce should NOT have been consumed by the failed attempt
    const retryResponse = invokeDoPost(harness, envelope);
    expect(retryResponse.body).toMatchObject({
      ok: true,
      submissionId: expect.stringMatching(/^SUB-/),
      replayed: false
    });
    expect(harness.sentEmails).toHaveLength(1);
  });
});
