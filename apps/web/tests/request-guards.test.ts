import { afterEach, describe, expect, it } from "vitest";
import {
  enforceRequestGuards,
  resetRequestGuardState
} from "../src/security/request-guards";

describe("enforceRequestGuards", () => {
  const snapshot = {
    SENDLY_MAX_PAYLOAD_BYTES: process.env.SENDLY_MAX_PAYLOAD_BYTES
  };

  afterEach(() => {
    if (snapshot.SENDLY_MAX_PAYLOAD_BYTES === undefined) {
      delete process.env.SENDLY_MAX_PAYLOAD_BYTES;
    } else {
      process.env.SENDLY_MAX_PAYLOAD_BYTES = snapshot.SENDLY_MAX_PAYLOAD_BYTES;
    }
  });

  it("rate limits within a window and decays after the window expires", () => {
    resetRequestGuardState();

    const first = enforceRequestGuards({
      origin: "https://preview.sendly.test",
      contentLength: 100,
      clientKey: "ip-hash-1",
      nowMs: 0
    });
    const second = enforceRequestGuards({
      origin: "https://preview.sendly.test",
      contentLength: 100,
      clientKey: "ip-hash-1",
      nowMs: 1
    });
    const third = enforceRequestGuards({
      origin: "https://preview.sendly.test",
      contentLength: 100,
      clientKey: "ip-hash-1",
      nowMs: 2
    });
    const fourth = enforceRequestGuards({
      origin: "https://preview.sendly.test",
      contentLength: 100,
      clientKey: "ip-hash-1",
      nowMs: 3
    });
    const afterWindow = enforceRequestGuards({
      origin: "https://preview.sendly.test",
      contentLength: 100,
      clientKey: "ip-hash-1",
      nowMs: 61_000
    });

    expect(first.allowed).toBe(true);
    expect(second.allowed).toBe(true);
    expect(third.allowed).toBe(true);
    expect(fourth.allowed).toBe(false);
    expect(fourth.reasons).toContain("rate-limited");
    expect(afterWindow.allowed).toBe(true);
  });

  it("rejects requests with missing or misleading content lengths when the body exceeds the limit", () => {
    resetRequestGuardState();
    process.env.SENDLY_MAX_PAYLOAD_BYTES = "10";

    const declaredTooLarge = enforceRequestGuards({
      origin: "https://preview.sendly.test",
      contentLength: 11,
      actualBodyBytes: 8,
      clientKey: "ip-hash-2",
      nowMs: 0
    });
    const actualTooLarge = enforceRequestGuards({
      origin: "https://preview.sendly.test",
      contentLength: Number.NaN,
      actualBodyBytes: 11,
      clientKey: "ip-hash-3",
      nowMs: 0
    });

    delete process.env.SENDLY_MAX_PAYLOAD_BYTES;

    expect(declaredTooLarge.allowed).toBe(false);
    expect(declaredTooLarge.reasons).toContain("payload-too-large");
    expect(actualTooLarge.allowed).toBe(false);
    expect(actualTooLarge.reasons).toContain("payload-too-large");
  });

  it("allows requests with missing or invalid content lengths when the actual body stays within the limit", () => {
    resetRequestGuardState();
    process.env.SENDLY_MAX_PAYLOAD_BYTES = "10";

    const smallActualBody = enforceRequestGuards({
      origin: "https://preview.sendly.test",
      contentLength: Number.NaN,
      actualBodyBytes: 9,
      clientKey: "ip-hash-5",
      nowMs: 0
    });

    delete process.env.SENDLY_MAX_PAYLOAD_BYTES;

    expect(smallActualBody.allowed).toBe(true);
    expect(smallActualBody.reasons).toEqual([]);
  });

  it("does not count a skipped pre-check toward the rate limit budget", () => {
    resetRequestGuardState();

    enforceRequestGuards({
      origin: "https://preview.sendly.test",
      contentLength: 1_000,
      clientKey: "ip-hash-4",
      nowMs: 0,
      skipRateLimit: true
    });

    const first = enforceRequestGuards({
      origin: "https://preview.sendly.test",
      contentLength: 100,
      clientKey: "ip-hash-4",
      nowMs: 1
    });
    const second = enforceRequestGuards({
      origin: "https://preview.sendly.test",
      contentLength: 100,
      clientKey: "ip-hash-4",
      nowMs: 2
    });
    const third = enforceRequestGuards({
      origin: "https://preview.sendly.test",
      contentLength: 100,
      clientKey: "ip-hash-4",
      nowMs: 3
    });
    const fourth = enforceRequestGuards({
      origin: "https://preview.sendly.test",
      contentLength: 100,
      clientKey: "ip-hash-4",
      nowMs: 4
    });

    expect(first.allowed).toBe(true);
    expect(second.allowed).toBe(true);
    expect(third.allowed).toBe(true);
    expect(fourth.allowed).toBe(false);
    expect(fourth.reasons).toContain("rate-limited");
  });
});
