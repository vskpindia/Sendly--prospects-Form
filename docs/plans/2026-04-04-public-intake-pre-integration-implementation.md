# Public Intake Pre-Integration Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build the public intake form, anti-fraud challenge flow, and submission shell now, before the client shares code and the live `Prospects` sheet, so later integration is limited to swapping adapters, mapping columns, and wiring secrets.

**Architecture:** Bootstrap a small `pnpm` monorepo with `apps/web` for the branded public intake and `packages/shared` for schemas, normalization, policy, fraud contracts, and private-writer contracts. Keep every client-specific dependency behind interfaces such as `PublicConfigProvider`, `TokenValidator`, `FraudChallengeVerifier`, `ProspectWriter`, and `ConfirmationQueue`, and use fake adapters plus fixtures to exercise the final behavior without touching real Google Sheets or Apps Script yet.

**Tech Stack:** TypeScript, `pnpm` workspaces, `Next.js` App Router, React, Zod, Vitest, React Testing Library, Playwright

---

## Assumptions

- The repository currently contains docs only and no app scaffold.
- Optional `snapshot-backed route UX` and click tracking remain `off` until the client explicitly asks for them.
- The pre-integration pass must not hardcode real sheet column order, Apps Script URLs, workbook IDs, or client-specific environment variable names.
- Default anti-fraud provider assumption is Cloudflare Turnstile, but the code must keep the provider swappable.
- The public form and endpoint should express final launch behavior, but the real private writer and real sheet append implementation are deferred until handoff.

## Not In Scope For This Pass

- Real Google Sheets append logic
- Real Apps Script deployment code
- Real token lookup against the client `Referrers` sheet
- Real `Submission Ledger` wiring
- Real confirmation email delivery
- Real custom-domain cutover and TLS work
- Real CAPTCHA provider credentials and verification endpoint wiring

### Task 1: Bootstrap the workspace and test harness

**Files:**
- Create: `package.json`
- Create: `pnpm-workspace.yaml`
- Create: `tsconfig.base.json`
- Create: `vitest.workspace.ts`
- Create: `playwright.config.ts`
- Create: `apps/web/package.json`
- Create: `apps/web/next.config.ts`
- Create: `apps/web/tsconfig.json`
- Create: `apps/web/app/layout.tsx`
- Create: `apps/web/app/globals.css`
- Create: `apps/web/app/page.tsx`
- Create: `apps/web/app/api/health/route.ts`
- Create: `apps/web/tests/health-route.test.ts`
- Create: `packages/shared/package.json`
- Create: `packages/shared/tsconfig.json`
- Create: `packages/shared/src/index.ts`
- Create: `packages/shared/tests/workspace-smoke.test.ts`

**Step 1: Write the failing tests**

```ts
import { describe, expect, it } from "vitest";
import { GET } from "../app/api/health/route";

describe("GET /api/health", () => {
  it("returns ok without exposing private identifiers", async () => {
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body).not.toHaveProperty("dataWorkbookId");
    expect(body).not.toHaveProperty("adminWorkbookId");
  });
});
```

```ts
import { describe, expect, it } from "vitest";
import { WORKSPACE_NAME } from "../src";

describe("shared workspace scaffold", () => {
  it("exports a named marker from the shared package", () => {
    expect(WORKSPACE_NAME).toBe("sendly-public-intake");
  });
});
```

**Step 2: Run tests to verify they fail**

Run:

- `pnpm install`
- `pnpm --filter web vitest run apps/web/tests/health-route.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/workspace-smoke.test.ts`

Expected: FAIL because the workspace, package manifests, and route modules do not exist yet.

**Step 3: Write minimal implementation**

Create the root workspace files, scaffold `apps/web` and `packages/shared`, add a minimal `Next.js` app shell, and expose a health route that proves the app is alive without leaking any private workbook metadata. Keep the root landing page simple and explicitly temporary.

**Step 4: Run tests to verify they pass**

Run:

- `pnpm --filter web vitest run apps/web/tests/health-route.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/workspace-smoke.test.ts`

Expected: PASS

**Step 5: Commit**

```bash
git add package.json pnpm-workspace.yaml tsconfig.base.json vitest.workspace.ts playwright.config.ts apps/web packages/shared
git commit -m "chore: bootstrap public intake workspace"
```

### Task 2: Build the shared submission domain and sheet contract

**Files:**
- Create: `packages/shared/src/submission-schema.ts`
- Create: `packages/shared/src/normalize.ts`
- Create: `packages/shared/src/submission-policy.ts`
- Create: `packages/shared/src/fraud-contract.ts`
- Create: `packages/shared/src/private-writer-contract.ts`
- Create: `packages/shared/src/prospect-sheet-contract.ts`
- Modify: `packages/shared/src/index.ts`
- Create: `packages/shared/tests/submission-schema.test.ts`
- Create: `packages/shared/tests/normalize.test.ts`
- Create: `packages/shared/tests/submission-policy.test.ts`
- Create: `packages/shared/tests/fraud-contract.test.ts`
- Create: `packages/shared/tests/private-writer-contract.test.ts`
- Create: `packages/shared/tests/prospect-sheet-contract.test.ts`

**Step 1: Write the failing tests**

```ts
import { describe, expect, it } from "vitest";
import { sanitizeSpreadsheetText, submissionSchema } from "../src/submission-schema";

describe("submissionSchema", () => {
  it("rejects a missing token and sanitizes formula-like input", () => {
    const result = submissionSchema.safeParse({
      referralToken: "",
      firstName: "=cmd",
      lastName: "Stone",
      email: "ava@example.com",
      phone: "+15551234567",
      propertyAddress: "1 Main St",
      comments: "Need a quote"
    });

    expect(result.success).toBe(false);
    expect(sanitizeSpreadsheetText("=2+2")).not.toBe("=2+2");
  });
});
```

```ts
import { describe, expect, it } from "vitest";
import { evaluateSubmissionPolicy } from "../src/submission-policy";

describe("evaluateSubmissionPolicy", () => {
  it("marks a repeat submission inside the throttle window as Throttled", () => {
    const result = evaluateSubmissionPolicy({
      existingProspects: [
        {
          normalizedEmail: "ava@example.com",
          normalizedPhone: "+15551234567",
          normalizedAddress: "1 main st",
          householdKey: "main-st-household",
          receivedAt: "2026-04-03T10:00:00.000Z"
        }
      ],
      incoming: {
        normalizedEmail: "ava@example.com",
        normalizedPhone: "+15551234567",
        normalizedAddress: "1 main st",
        householdKey: "main-st-household",
        receivedAt: "2026-04-03T12:00:00.000Z"
      },
      throttleHours: 24
    });

    expect(result.status).toBe("Throttled");
    expect(result.sendConfirmation).toBe(false);
  });
});
```

```ts
import { describe, expect, it } from "vitest";
import { prospectSheetContract } from "../src/prospect-sheet-contract";

describe("prospectSheetContract", () => {
  it("requires idempotency, dedupe, and confirmation columns in the canonical model", () => {
    expect(prospectSheetContract.requiredColumns).toEqual(
      expect.arrayContaining([
        "Submission ID",
        "Idempotency Key",
        "Dedupe Fingerprint",
        "Submission Status",
        "Confirmation Status"
      ])
    );
  });
});
```

```ts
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
```

**Step 2: Run tests to verify they fail**

Run:

- `pnpm --filter @sendly/shared vitest run packages/shared/tests/submission-schema.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/normalize.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/submission-policy.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/fraud-contract.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/private-writer-contract.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/prospect-sheet-contract.test.ts`

Expected: FAIL because the shared intake domain modules do not exist yet.

**Step 3: Write minimal implementation**

Implement the canonical pre-integration domain model in `packages/shared`:

- submission schema with the target public fields
- normalization helpers for email, phone, address, and household key
- formula-injection sanitization
- duplicate and throttle policy helpers
- provider-neutral fraud-signal and challenge-verification contracts
- private-writer request and response contract types
- a canonical `Prospects` sheet contract object that the later integration layer can map to the client’s real headers

Do not bake in real client header names beyond the canonical contract defined by the docs.

**Step 4: Run tests to verify they pass**

Run:

- `pnpm --filter @sendly/shared vitest run packages/shared/tests/submission-schema.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/normalize.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/submission-policy.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/fraud-contract.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/private-writer-contract.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/prospect-sheet-contract.test.ts`

Expected: PASS

**Step 5: Commit**

```bash
git add packages/shared
git commit -m "feat: add shared intake domain contracts"
```

### Task 3: Add swappable adapter interfaces and fake providers

**Files:**
- Create: `apps/web/src/adapters/public-config/public-config-provider.ts`
- Create: `apps/web/src/adapters/public-config/mock-public-config-provider.ts`
- Create: `apps/web/src/adapters/token-validator/token-validator.ts`
- Create: `apps/web/src/adapters/token-validator/mock-token-validator.ts`
- Create: `apps/web/src/adapters/fraud-challenge/fraud-challenge-verifier.ts`
- Create: `apps/web/src/adapters/fraud-challenge/mock-fraud-challenge-verifier.ts`
- Create: `apps/web/src/adapters/prospect-writer/prospect-writer.ts`
- Create: `apps/web/src/adapters/prospect-writer/mock-prospect-writer.ts`
- Create: `apps/web/src/adapters/confirmation-queue/confirmation-queue.ts`
- Create: `apps/web/src/adapters/confirmation-queue/mock-confirmation-queue.ts`
- Create: `apps/web/src/fixtures/mock-referrers.ts`
- Create: `apps/web/src/fixtures/mock-prospects.ts`
- Create: `apps/web/src/lib/container.ts`
- Create: `apps/web/tests/mock-adapters.test.ts`

**Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { createAppContainer } from "../src/lib/container";

describe("createAppContainer", () => {
  it("uses fake providers that exercise accepted, throttled, and replay outcomes", async () => {
    const container = createAppContainer({ mode: "test" });

    const first = await container.prospectWriter.record({
      referralToken: "abc123456789def0",
      idempotencyKey: "k1",
      normalizedEmail: "ava@example.com"
    } as never);

    const replay = await container.prospectWriter.record({
      referralToken: "abc123456789def0",
      idempotencyKey: "k1",
      normalizedEmail: "ava@example.com"
    } as never);

    expect(first.status).toBe("Accepted");
    expect(replay.replayed).toBe(true);
  });
});
```

**Step 2: Run test to verify it fails**

Run:

- `pnpm --filter web vitest run apps/web/tests/mock-adapters.test.ts`

Expected: FAIL because the adapter interfaces and fake container do not exist.

**Step 3: Write minimal implementation**

Define the provider boundaries now:

- `PublicConfigProvider` returns only sanitized branding fields
- `TokenValidator` answers token-format and token-existence questions for UX and orchestration
- `FraudChallengeVerifier` validates a provider-neutral challenge token and returns a normalized verification outcome
- `ProspectWriter` accepts the canonical write request and returns the canonical outcome
- `ConfirmationQueue` models queued confirmation behavior without sending real mail

Provide fake implementations backed by fixtures so the public app can be built and tested against deterministic outcomes without access to the client’s code or live sheets.

**Step 4: Run test to verify it passes**

Run:

- `pnpm --filter web vitest run apps/web/tests/mock-adapters.test.ts`

Expected: PASS

**Step 5: Commit**

```bash
git add apps/web/src/adapters apps/web/src/fixtures apps/web/src/lib apps/web/tests/mock-adapters.test.ts
git commit -m "feat: add swappable intake adapters"
```

### Task 4: Build the branded referral route and form shell

**Files:**
- Create: `apps/web/app/ref/[token]/page.tsx`
- Create: `apps/web/app/ref/[token]/ReferralForm.tsx`
- Create: `apps/web/src/components/FraudChallengeField.tsx`
- Create: `apps/web/src/public-config.ts`
- Create: `apps/web/src/request-metadata.ts`
- Modify: `apps/web/app/globals.css`
- Create: `apps/web/tests/referral-form.test.tsx`
- Create: `apps/web/tests/referral-route.test.tsx`

**Step 1: Write the failing tests**

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ReferralForm from "../app/ref/[token]/ReferralForm";

describe("ReferralForm", () => {
  it("renders the required intake fields, token field, and honeypot control", () => {
    render(
      <ReferralForm
        referralToken="abc123456789def0"
        publicConfig={{ companyName: "Sendly Homes", formIntro: "Tell us about your project." } as never}
      />
    );

    expect(screen.getByLabelText(/first name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/last name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/phone/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/property address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/comments/i)).toBeInTheDocument();
    expect(screen.getByTestId("fraud-challenge-field")).toBeInTheDocument();
    expect(screen.getByLabelText(/website/i)).toHaveAttribute("tabindex", "-1");
    expect(screen.getByDisplayValue("abc123456789def0")).toBeInTheDocument();
  });
});
```

```ts
import { describe, expect, it } from "vitest";
import Page from "../app/ref/[token]/page";

describe("/ref/[token]", () => {
  it("renders for a well-formed token without requiring a web-readable referrer snapshot", async () => {
    const view = await Page({ params: Promise.resolve({ token: "abc123456789def0" }) } as never);
    expect(view).toBeTruthy();
  });
});
```

**Step 2: Run tests to verify they fail**

Run:

- `pnpm --filter web vitest run apps/web/tests/referral-form.test.tsx`
- `pnpm --filter web vitest run apps/web/tests/referral-route.test.tsx`

Expected: FAIL because the route and form components do not exist.

**Step 3: Write minimal implementation**

Build the referral route and branded form using only the fake `PublicConfigProvider`. Reject malformed token shapes at the route boundary, but do not require authoritative token existence at render time because the docs say route rendering must work without a snapshot-backed dependency when that optional feature is off.

The form should:

- show only the intake fields
- preserve the token
- include a provider-neutral challenge field with Turnstile as the default implementation target
- include a honeypot
- stay visually simple and intentionally temporary
- avoid any admin or reporting UI

**Step 4: Run tests to verify they pass**

Run:

- `pnpm --filter web vitest run apps/web/tests/referral-form.test.tsx`
- `pnpm --filter web vitest run apps/web/tests/referral-route.test.tsx`

Expected: PASS

**Step 5: Commit**

```bash
git add apps/web/app/ref apps/web/src/public-config.ts apps/web/src/request-metadata.ts apps/web/app/globals.css apps/web/tests
git commit -m "feat: add branded referral form shell"
```

### Task 5: Build the public submission endpoint, request guards, and safe logging

**Files:**
- Create: `apps/web/app/api/referrals/submit/route.ts`
- Create: `apps/web/src/config.ts`
- Create: `apps/web/src/security/bot-check.ts`
- Create: `apps/web/src/security/request-guards.ts`
- Create: `apps/web/src/security/verify-fraud-challenge.ts`
- Create: `apps/web/src/logging/safe-request-log.ts`
- Create: `apps/web/src/internal/private-append-client.ts`
- Create: `apps/web/src/services/submit-prospect.ts`
- Create: `apps/web/tests/submission-route.validation.test.ts`
- Create: `apps/web/tests/request-guards.test.ts`
- Create: `apps/web/tests/private-append-auth.test.ts`
- Create: `apps/web/tests/fraud-challenge.test.ts`
- Create: `apps/web/tests/runtime-log-redaction.test.ts`
- Create: `apps/web/tests/submit-prospect.test.ts`

**Step 1: Write the failing tests**

```ts
import { describe, expect, it } from "vitest";
import { POST } from "../app/api/referrals/submit/route";

describe("POST /api/referrals/submit", () => {
  it("rejects malformed payloads, failed challenge verification, and unknown tokens before returning a success response", async () => {
    const request = new Request("http://localhost/api/referrals/submit", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://preview.sendly.test" },
      body: JSON.stringify({
        referralToken: "bad",
        challengeToken: "bad-challenge",
        firstName: "Ava",
        email: "not-an-email"
      })
    });

    const response = await POST(request);
    expect(response.status).toBeGreaterThanOrEqual(400);
  });
});
```

```ts
import { describe, expect, it } from "vitest";
import { verifyFraudChallenge } from "../src/security/verify-fraud-challenge";

describe("verifyFraudChallenge", () => {
  it("returns a rejected outcome when provider verification fails", async () => {
    const result = await verifyFraudChallenge({
      provider: "turnstile",
      challengeToken: "bad-challenge"
    } as never);

    expect(result.ok).toBe(false);
  });
});
```

```ts
import { describe, expect, it } from "vitest";
import { signPrivateAppendRequest } from "../src/internal/private-append-client";

describe("signPrivateAppendRequest", () => {
  it("creates timestamp, key id, and body signature headers", async () => {
    const signed = await signPrivateAppendRequest({
      body: { referralToken: "abc123456789def0" },
      secret: "test-secret",
      keyId: "current"
    } as never);

    expect(signed.headers["x-sendly-signature"]).toBeTruthy();
    expect(signed.headers["x-sendly-timestamp"]).toBeTruthy();
    expect(signed.headers["x-sendly-key-id"]).toBe("current");
  });
});
```

```ts
import { describe, expect, it } from "vitest";
import { redactRequestLog } from "../src/logging/safe-request-log";

describe("redactRequestLog", () => {
  it("omits raw payloads, workbook ids, and secrets", () => {
    const log = redactRequestLog({
      rawBody: "{\"email\":\"ava@example.com\"}",
      adminWorkbookId: "sheet-1",
      signature: "secret",
      status: "rejected"
    } as never);

    expect(log).not.toHaveProperty("rawBody");
    expect(log).not.toHaveProperty("adminWorkbookId");
    expect(log).not.toHaveProperty("signature");
  });
});
```

**Step 2: Run tests to verify they fail**

Run:

- `pnpm --filter web vitest run apps/web/tests/submission-route.validation.test.ts`
- `pnpm --filter web vitest run apps/web/tests/request-guards.test.ts`
- `pnpm --filter web vitest run apps/web/tests/private-append-auth.test.ts`
- `pnpm --filter web vitest run apps/web/tests/fraud-challenge.test.ts`
- `pnpm --filter web vitest run apps/web/tests/runtime-log-redaction.test.ts`
- `pnpm --filter web vitest run apps/web/tests/submit-prospect.test.ts`

Expected: FAIL because the submission endpoint and service modules do not exist.

**Step 3: Write minimal implementation**

Implement the public request path now, but keep the last mile swappable:

- parse and validate the payload with `packages/shared`
- verify the anti-fraud challenge token before writer delegation
- enforce bot, origin, payload-size, and rate-limit guards
- derive request metadata and idempotency helpers
- create signed private-writer headers
- delegate to the `ProspectWriter` interface through the container
- return canonical outcomes such as accepted, throttled, duplicate, replayed, invalid token, failed challenge, and generic failure
- log only allowlisted metadata

Do not call any real Google service here. The fake writer should be the only active backing provider in this pass.

**Step 4: Run tests to verify they pass**

Run:

- `pnpm --filter web vitest run apps/web/tests/submission-route.validation.test.ts`
- `pnpm --filter web vitest run apps/web/tests/request-guards.test.ts`
- `pnpm --filter web vitest run apps/web/tests/private-append-auth.test.ts`
- `pnpm --filter web vitest run apps/web/tests/fraud-challenge.test.ts`
- `pnpm --filter web vitest run apps/web/tests/runtime-log-redaction.test.ts`
- `pnpm --filter web vitest run apps/web/tests/submit-prospect.test.ts`

Expected: PASS

**Step 5: Commit**

```bash
git add apps/web/app/api apps/web/src/config.ts apps/web/src/security apps/web/src/logging apps/web/src/internal apps/web/src/services apps/web/tests
git commit -m "feat: add pre-integration submission endpoint shell"
```

### Task 6: Build deterministic fake writer behavior and end-to-end coverage

**Files:**
- Modify: `apps/web/src/adapters/prospect-writer/mock-prospect-writer.ts`
- Modify: `apps/web/src/adapters/confirmation-queue/mock-confirmation-queue.ts`
- Create: `tests/integration/preintegration-submission-flow.test.ts`
- Create: `tests/e2e/referral-submission.spec.ts`
- Create: `docs/runbooks/public-intake-integration-handoff.md`
- Create: `docs/runbooks/prospect-sheet-mapping-template.md`

**Step 1: Write the failing tests**

```ts
import { describe, expect, it } from "vitest";
import { runPreintegrationSubmissionFlow } from "./helpers/run-preintegration-submission-flow";

describe("pre-integration submission flow", () => {
  it("records one accepted row, returns replay outcomes deterministically, and queues confirmation", async () => {
    const result = await runPreintegrationSubmissionFlow();

    expect(result.first.status).toBe("Accepted");
    expect(result.replay.replayed).toBe(true);
    expect(result.first.confirmationStatus).toBe("Pending");
  });
});
```

```ts
import { test, expect } from "@playwright/test";

test("prospect can submit the branded referral form against fake providers", async ({ page }) => {
  await page.goto("/ref/abc123456789def0");
  await page.getByLabel("First Name").fill("Ava");
  await page.getByLabel("Last Name").fill("Stone");
  await page.getByLabel("Email").fill("ava@example.com");
  await page.getByLabel("Phone").fill("+15551234567");
  await page.getByLabel("Property Address").fill("1 Main St");
  await page.getByLabel("Comments").fill("Need a quote");
  await page.getByRole("button", { name: /submit/i }).click();

  await expect(page.getByText(/thanks/i)).toBeVisible();
});
```

**Step 2: Run tests to verify they fail**

Run:

- `pnpm vitest run tests/integration/preintegration-submission-flow.test.ts`
- `pnpm playwright test tests/e2e/referral-submission.spec.ts`

Expected: FAIL because the fake writer state machine and end-to-end test harness are not complete.

**Step 3: Write minimal implementation**

Upgrade the fake `ProspectWriter` and fake `ConfirmationQueue` so they model the real launch behaviors:

- accepted non-throttled submissions create one canonical row with `Confirmation Status = Pending`
- repeated requests with the same idempotency key return the existing outcome
- throttled submissions are logged but suppress confirmation
- duplicate and invalid-token outcomes are deterministic and traceable
- failed challenge outcomes are deterministic and stop before canonical write simulation

Document the post-handoff swap points in a short runbook:

- which adapter gets replaced by client code
- which challenge provider verifier gets replaced by the real Turnstile or equivalent adapter
- which shared contract maps to the client sheet
- which environment variables and secrets must be wired later
- which tests must stay green after real integration

**Step 4: Run tests to verify they pass**

Run:

- `pnpm vitest run tests/integration/preintegration-submission-flow.test.ts`
- `pnpm playwright test tests/e2e/referral-submission.spec.ts`

Expected: PASS

**Step 5: Commit**

```bash
git add apps/web/src/adapters tests/integration tests/e2e docs/runbooks
git commit -m "test: add pre-integration intake flow coverage"
```

### Task 7: Add the pre-integration release checkpoint

**Files:**
- Modify: `docs/runbooks/verification-matrix.md`
- Modify: `docs/runbooks/testing-guide.md`

**Step 1: Write the failing check**

Add a pre-integration-only row to the verification docs that explicitly distinguishes:

- what is now fully implemented and testable without the client handoff
- what remains blocked on real client code, real sheet structure, and real secrets

**Step 2: Run verification to confirm the docs are incomplete before the update**

Run:

- `rg -n "pre-integration" docs/runbooks/verification-matrix.md docs/runbooks/testing-guide.md`

Expected: no relevant pre-integration guidance yet

**Step 3: Write minimal implementation**

Update the runbooks so the pre-integration shell has a visible checkpoint with these exit conditions:

- all shared-domain tests pass
- all web route and request-guard tests pass
- integration and browser flow tests pass against fake providers
- no code path depends on a real workbook ID, Apps Script URL, or live sheet headers
- the handoff docs identify every swap point cleanly

Also document the blocked items that must wait for the client handoff:

- real `Prospects` sheet mapping
- real `Referrers` token lookup
- real `Submission Ledger`
- real private writer auth and endpoint
- real confirmation template and sender wiring
- real challenge provider site key and secret wiring

**Step 4: Run verification to confirm the docs now include the checkpoint**

Run:

- `rg -n "pre-integration" docs/runbooks/verification-matrix.md docs/runbooks/testing-guide.md`

Expected: matches for the new checkpoint guidance

**Step 5: Commit**

```bash
git add docs/runbooks/verification-matrix.md docs/runbooks/testing-guide.md
git commit -m "docs: add pre-integration intake checkpoint"
```

## Final Pre-Integration Verification

Run:

- `pnpm --filter @sendly/shared vitest run packages/shared/tests/submission-schema.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/normalize.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/submission-policy.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/private-writer-contract.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/prospect-sheet-contract.test.ts`
- `pnpm --filter web vitest run apps/web/tests/health-route.test.ts`
- `pnpm --filter web vitest run apps/web/tests/mock-adapters.test.ts`
- `pnpm --filter web vitest run apps/web/tests/referral-form.test.tsx`
- `pnpm --filter web vitest run apps/web/tests/referral-route.test.tsx`
- `pnpm --filter web vitest run apps/web/tests/submission-route.validation.test.ts`
- `pnpm --filter web vitest run apps/web/tests/request-guards.test.ts`
- `pnpm --filter web vitest run apps/web/tests/private-append-auth.test.ts`
- `pnpm --filter web vitest run apps/web/tests/fraud-challenge.test.ts`
- `pnpm --filter web vitest run apps/web/tests/runtime-log-redaction.test.ts`
- `pnpm --filter web vitest run apps/web/tests/submit-prospect.test.ts`
- `pnpm vitest run tests/integration/preintegration-submission-flow.test.ts`
- `pnpm playwright test tests/e2e/referral-submission.spec.ts`

Expected:

- all tests pass against fake providers
- the public app behaves like the final intake slice from the user’s perspective
- every real integration dependency remains isolated behind a documented adapter or mapping seam

## Post-Handoff Patch Scope

After the client sends code and the live sheet, the follow-up patch should touch only these seams:

- replace fake `PublicConfigProvider` with the client’s real sanitized config reader
- replace fake `TokenValidator` with the client’s real token lookup
- replace fake `ProspectWriter` with the real private writer client
- map the canonical `Prospects` contract onto the client’s actual headers
- wire real confirmation templates and sender configuration
- rerun the existing suites plus a staging smoke flow
- wire the real CAPTCHA provider site key, secret, and verification adapter
