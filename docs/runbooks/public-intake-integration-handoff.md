# Public Intake Integration Handoff

This pre-integration shell is built so the client handoff is mostly adapter replacement, not a rewrite.

## Swap points

- Replace `apps/web/src/adapters/public-config/mock-public-config-provider.ts` with the client-backed public config reader.
- Replace `apps/web/src/adapters/token-validator/mock-token-validator.ts` with the live referral-token lookup against the client referral engine.
- Replace `apps/web/src/adapters/fraud-challenge/mock-fraud-challenge-verifier.ts` with the real Turnstile or equivalent challenge verifier.
- Replace `apps/web/src/adapters/prospect-writer/mock-prospect-writer.ts` with the client private writer that appends to the real `Prospects` sheet.
- Replace `apps/web/src/adapters/confirmation-queue/mock-confirmation-queue.ts` with the client confirmation-email queue or dispatcher.

## Shared contract boundaries

- The public submit path expects the request payload shape from `packages/shared/src/submission-schema.ts`.
- The private writer request and response contract is defined in `packages/shared/src/private-writer-contract.ts`.
- Accepted private-writer responses must include `submissionId` so confirmation queueing can happen without adapter-specific out-of-band data.
- The prospect sheet column contract starts from `packages/shared/src/prospect-sheet-contract.ts`.
- Keep the public API response shape stable even when the real writer adds more internal metadata.

## Environment wiring to replace later

- `SENDLY_ALLOWED_ORIGINS`
- `SENDLY_MAX_PAYLOAD_BYTES`
- `SENDLY_MAX_REQUESTS_PER_CLIENT`
- `SENDLY_SIGNING_KEY_ID`
- `SENDLY_SIGNING_SECRET`
- Any challenge-provider secret or site-key variables required by the client verifier

## Tests that must stay green after client integration

- `pnpm.cmd --filter web vitest run apps/web/tests/submission-route.validation.test.ts`
- `pnpm.cmd --filter web vitest run apps/web/tests/submit-prospect.test.ts`
- `pnpm.cmd vitest run tests/integration/preintegration-submission-flow.test.ts`
- `pnpm.cmd exec playwright test tests/e2e/referral-submission.spec.ts`

## Expected real-integration edits

- Map the fake canonical row fields to the real `Prospects` sheet columns.
- Preserve idempotency-key replay behavior.
- Preserve failed-challenge short-circuit behavior before any canonical write.
- Preserve confirmation suppression for throttled outcomes.
