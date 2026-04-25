import { describe, expect, it } from "vitest";
import { mockProspectWriterFixtures } from "../../apps/web/src/fixtures/mock-adapter-fixtures";
import { runPreintegrationSubmissionFlow } from "./helpers/run-preintegration-submission-flow";

describe("pre-integration submission flow", () => {
  it("routes accepted, replay, throttled, duplicate, invalid-token, and failed-challenge outcomes through submitProspect", async () => {
    const result = await runPreintegrationSubmissionFlow();

    expect(result.first).toMatchObject({
      status: "Accepted",
      replayed: false,
      confirmationStatus: "Pending"
    });
    expect(result.replay).toMatchObject({
      status: "Accepted",
      replayed: true,
      confirmationStatus: "Pending"
    });
    expect(result.throttled).toMatchObject({
      status: "Throttled",
      replayed: false,
      confirmationStatus: "Suppressed"
    });
    expect(result.duplicate).toMatchObject({
      status: "Duplicate",
      replayed: false,
      confirmationStatus: "NotQueued"
    });
    expect(result.suppressedConfirmation).toMatchObject({
      status: "Accepted",
      replayed: false,
      confirmationStatus: "NotQueued",
      submissionId: "submission-suppress-fixture"
    });
    expect(result.invalidToken).toMatchObject({
      status: "InvalidToken",
      replayed: false,
      confirmationStatus: "NotQueued"
    });
    expect(result.failedChallenge).toMatchObject({
      status: "FailedChallenge",
      replayed: false,
      confirmationStatus: "NotQueued"
    });

    expect(result.writerState.canonicalRows).toHaveLength(2);
    expect(result.writerState.canonicalRows[0]).toMatchObject({
      referralToken: "abc123456789def0",
      firstName: "Ava",
      lastName: "Stone",
      email: "ava@example.com",
      phone: expect.stringContaining("15551234567"),
      propertyAddress: "1 Main St",
      comments: "Need a quote",
      confirmationStatus: "Pending"
    });
    expect(result.writerState.canonicalRows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          email: mockProspectWriterFixtures.suppressedQueueEmail,
          confirmationStatus: "NotQueued"
        })
      ])
    );
    expect(result.writerState.attemptLog).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ status: "Accepted" }),
        expect.objectContaining({ status: "Throttled" }),
        expect.objectContaining({ status: "Duplicate" })
      ])
    );
    expect(result.writerState.attemptLog).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ status: "FailedChallenge" }),
        expect.objectContaining({ status: "InvalidToken" })
      ])
    );
    expect(result.confirmationState.events).toEqual([
      expect.objectContaining({
        queued: true
      }),
      expect.objectContaining({
        submissionId: "submission-suppress-fixture",
        queued: false
      })
    ]);
  });
});
