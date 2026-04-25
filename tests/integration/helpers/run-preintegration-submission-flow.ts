import {
  mockFraudChallengeFixtures,
  mockProspectWriterFixtures
} from "../../../apps/web/src/fixtures/mock-adapter-fixtures";
import {
  getMockConfirmationQueueState,
  resetMockConfirmationQueueState
} from "../../../apps/web/src/adapters/confirmation-queue/mock-confirmation-queue";
import {
  getMockProspectWriterState,
  resetMockProspectWriterState
} from "../../../apps/web/src/adapters/prospect-writer/mock-prospect-writer";
import { submitProspect } from "../../../apps/web/src/services/submit-prospect";

export async function runPreintegrationSubmissionFlow() {
  resetMockProspectWriterState();
  resetMockConfirmationQueueState();

  const first = await submitProspect(
    {
      referralToken: "abc123456789def0",
      challengeToken: mockFraudChallengeFixtures.acceptedToken,
      firstName: "Ava",
      lastName: "Stone",
      email: "ava@example.com",
      phone: "+15551234567",
      propertyAddress: "1 Main St",
      comments: "Need a quote"
    },
    {
      clientIp: "203.0.113.10",
      userAgent: "Playwright/Task6"
    }
  );

  const replay = await submitProspect(
    {
      referralToken: "abc123456789def0",
      challengeToken: mockFraudChallengeFixtures.acceptedToken,
      firstName: "Ava",
      lastName: "Stone",
      email: "ava@example.com",
      phone: "+15551234567",
      propertyAddress: "1 Main St",
      comments: "Need a quote"
    },
    {
      clientIp: "203.0.113.10",
      userAgent: "Playwright/Task6"
    }
  );

  const throttled = await submitProspect(
    {
      referralToken: "abc123456789def0",
      challengeToken: mockFraudChallengeFixtures.acceptedToken,
      firstName: "Theo",
      lastName: "Throttle",
      email: mockProspectWriterFixtures.throttledEmail,
      phone: "+15550000001",
      propertyAddress: "24 Throttle Ave",
      comments: "Need help soon"
    },
    {
      clientIp: "203.0.113.11",
      userAgent: "Playwright/Task6-Throttle"
    }
  );

  const duplicate = await submitProspect(
    {
      referralToken: "abc123456789def0",
      challengeToken: mockFraudChallengeFixtures.acceptedToken,
      firstName: "Drew",
      lastName: "Duplicate",
      email: mockProspectWriterFixtures.duplicateEmail,
      phone: "+15550000002",
      propertyAddress: "25 Duplicate Ave",
      comments: "Checking on the same project"
    },
    {
      clientIp: "203.0.113.12",
      userAgent: "Playwright/Task6-Duplicate"
    }
  );

  const suppressedConfirmation = await submitProspect(
    {
      referralToken: "abc123456789def0",
      challengeToken: mockFraudChallengeFixtures.acceptedToken,
      firstName: "Quinn",
      lastName: "Queue",
      email: mockProspectWriterFixtures.suppressedQueueEmail,
      phone: "+15550000005",
      propertyAddress: "28 Queue Ave",
      comments: "Should enqueue manually later"
    },
    {
      clientIp: "203.0.113.15",
      userAgent: "Playwright/Task6-QueueSuppress"
    }
  );

  const invalidToken = await submitProspect(
    {
      referralToken: "badbadbadbadbad0",
      challengeToken: mockFraudChallengeFixtures.acceptedToken,
      firstName: "Ivy",
      lastName: "Invalid",
      email: "invalid@example.com",
      phone: "+15550000003",
      propertyAddress: "26 Invalid Ave",
      comments: "Should fail token validation"
    },
    {
      clientIp: "203.0.113.13",
      userAgent: "Playwright/Task6-Invalid"
    }
  );

  const failedChallenge = await submitProspect(
    {
      referralToken: "abc123456789def0",
      challengeToken: mockFraudChallengeFixtures.rejectedToken,
      firstName: "Faye",
      lastName: "Challenge",
      email: "challenge@example.com",
      phone: "+15550000004",
      propertyAddress: "27 Challenge Ave",
      comments: "Should fail challenge verification"
    },
    {
      clientIp: "203.0.113.14",
      userAgent: "Playwright/Task6-Challenge"
    }
  );

  return {
    first,
    replay,
    throttled,
    duplicate,
    suppressedConfirmation,
    invalidToken,
    failedChallenge,
    writerState: getMockProspectWriterState(),
    confirmationState: getMockConfirmationQueueState()
  };
}
