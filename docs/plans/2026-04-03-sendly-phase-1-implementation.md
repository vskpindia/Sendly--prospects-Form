# Sendly Referral Engine Phase 1 Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build a production-grade single-client Phase 1 Sendly referral engine in two rollout slices: ship the internal referrer engine first, keep the business-data workbook limited to `Referrers` and `Prospects`, and activate public prospect intake only after setup and operational readiness are proven.

**Architecture:** Use a small monorepo with `apps/web` for the public intake surface, `apps/gas` for internal Apps Script automation, and `packages/shared` for schemas, constants, and cross-surface logic. Keep business data in one workbook, config and operations in a separate admin workbook, publish a sanitized public-config snapshot for the web layer, keep the public write path narrow, hand canonical prospect writes to a private internal writer, move noncritical work to internal scheduled jobs, and avoid tenant-specific abstractions in Phase 1. Treat read-only referrer-index snapshots and click tracking as optional UX features behind an explicit gate, not as baseline Phase 1 write-path requirements.

**Tech Stack:** `Next.js`, `TypeScript`, `Vercel`, Google Sheets, Google Apps Script, `vitest`, `zod`, `clasp`

## Rollout Sequence

- Slice 1: foundation, workbook setup, `masterSetup()`, Drive folder creation, Script Properties persistence and verification, onboarding through `Config` and `Email Settings`, referrer links, QR generation, welcome emails, trigger and log-backup setup, and internal referrer-setup health visibility
- Slice 2: branded public intake, submission validation, formula-safe writes, append-only prospect and log rows, later Phase 1 prospect workflows, suspicious-referral review, and full release verification

## Hard Boundaries

- The business-data workbook contains only `Referrers` and `Prospects`.
- `Config`, `Email Settings`, `Public Config`, `System Log`, `Errors`, `Dashboard`, `Leaderboard`, `Submission Ledger`, trigger-state metadata, backup-state metadata, and helper tabs live only in the admin workbook.
- Slice 1 dashboard work is limited to internal referrer-setup health. Prospect funnel metrics are not part of the Slice 1 gate.
- Do not introduce tenant registries, client loaders, per-client deployment layers, or any other multi-client architecture in Phase 1.
- Public request success must never depend on confirmation-email delivery, dashboard refreshes, leaderboard refreshes, or Apps Script trigger timing.
- Public intake must never append directly to Sheets from the web runtime. The public API must delegate canonical prospect writes to a private internal writer that owns locking and idempotency reservation.
- The private internal writer is the authoritative validator for referral-token existence against live `Referrers` data. Web-side token checks are only for UX and must never be the only validation layer.
- The web-to-GAS write contract must use signed server-to-server requests with timestamped replay protection. No unauthenticated direct append endpoint is acceptable.
- Derived reporting outputs such as referral counts, conversion counts, and leaderboard rank must be rebuilt from source records. If cached in sheets later, those caches are convenience fields only and never authoritative.
- Public web-runtime logs must never include raw submission payloads, normalized PII, request signatures, secrets, or workbook IDs. Runtime diagnostics must use structured allowlisted fields only.

## Extension Rules

- Keep request and domain contracts in `packages/shared` so new features extend shared types, schemas, lifecycle states, submission policy rules, and log contracts instead of duplicating them in `apps/web` or `apps/gas`.
- Keep `apps/web` responsible only for public intake, validation, and append-safe writes. New business operations should not be added to the public app.
- Keep `apps/gas` responsible only for internal operations, scheduled jobs, workbook setup, and admin workflows.
- Put integrations behind small adapters such as token lookup, signed private writes, Sheets writes, QR generation, and email delivery so future providers or workflows can be added without rewriting calling code.
- If referrer-index snapshots or click tracking are enabled, keep them PII-free, versioned, and fully removable without changing canonical submission behavior.
- Publish non-secret branding and runtime values through an explicit `Public Config` snapshot instead of letting `apps/web` read internal admin tabs ad hoc.
- Centralize statuses, column names, sheet names, config keys, and merge tags so future requirements extend config and enums instead of scattering string literals.
- Treat workbook columns and helper tabs as versioned contracts from the first implementation task. No task may rely on a new sheet shape until an additive migration step and a regression test exist for it.
- Keep logging schema-strict and privacy-minimized. `System Log` and `Errors` must use explicit field allowlists and must not become a second store of referrer or prospect PII.
- Prefer append-only events and derived metrics over in-place hidden side effects. This keeps future features auditable and easier to add safely.
- Keep all workbook IDs, sender settings, and deployment secrets out of public code and out of the business-data workbook.

## Verification Discipline

- Treat automated verification as the default proof for product behavior. Manual verification is reserved for external infrastructure, real mailbox rendering, and one live UAT-style journey per release gate.
- Every requirement added to Phase 1 must map to at least one automated test suite or one explicitly justified release-only manual check. Do not leave requirements covered only by prose.
- Create `docs/runbooks/verification-matrix.md` before implementation starts and update it at every checkpoint so requirement coverage gaps are found before they turn into manual cleanup.
- Checkpoint pass criteria must rely on executable evidence from unit, contract, integration, E2E, or smoke tests. Manual review may confirm production parity, but it must not be the primary proof for rerun safety, negative paths, schema correctness, or data-integrity rules.
- Build and reuse deterministic test fixtures instead of repeating ad hoc setup in each suite. At minimum maintain fixture helpers for workbook state builders, fake clock control, fake `LockService`, fake QR providers, fake mail sender, and signed-request generation.
- Test workbook contracts directly. Exact headers, required columns, allowed optional columns, migration upgrades, and privacy-safe log schemas must all be asserted in code, not inferred from setup success.
- Test the private writer with a concurrency matrix, not only single-request cases. Cover replay of the same idempotency key, near-concurrent submissions for the same prospect with different idempotency keys, stale signatures, rotated secrets, and retry-after-timeout behavior.
- Keep manual checklists intentionally short. If a manual checkpoint item can be modeled with seeded workbook data or mocked providers, move it into automation and remove it from the gate.

---

### Task 0: Create the requirement-to-evidence verification matrix

**Files:**
- Create: `docs/runbooks/verification-matrix.md`

**Step 1: Build the initial matrix**

Map every in-scope requirement from `Referral_engine_requirement_doc.md` to:

- one or more planned automated suites
- one release-only manual check if automation is not appropriate
- the task and checkpoint that own that evidence

**Step 2: Review for gaps before implementation starts**

Confirm the matrix explicitly covers:

- workbook boundaries and setup idempotence
- processed-flag safety and rerun safety
- private-writer authentication, idempotency, and append-only logging
- backup coverage and restore readiness
- public-config privacy boundaries and web-runtime log redaction
- minimal-manual release checks only

Expected: no in-scope Phase 1 requirement remains unmapped.

**Step 3: Keep it live**

Update the matrix whenever scope changes and at every checkpoint review. If a task adds behavior without adding mapped evidence, stop and add that coverage plan before moving on.

**Step 4: Commit**

```bash
git add docs/runbooks/verification-matrix.md
git commit -m "docs: add phase 1 verification matrix"
```

### Task 1: Bootstrap the monorepo

**Files:**
- Create: `package.json`
- Create: `pnpm-workspace.yaml`
- Create: `tsconfig.base.json`
- Create: `.gitignore`
- Create: `README.md`
- Create: `apps/web/package.json`
- Create: `apps/gas/package.json`
- Create: `packages/shared/package.json`
- Test: `tests/smoke/workspace-layout.test.ts`

**Step 1: Write the failing test**

```ts
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("workspace layout", () => {
  it("contains apps/web, apps/gas, and packages/shared", () => {
    expect(existsSync("apps/web")).toBe(true);
    expect(existsSync("apps/gas")).toBe(true);
    expect(existsSync("packages/shared")).toBe(true);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/smoke/workspace-layout.test.ts`
Expected: FAIL because the workspace folders do not exist yet.

**Step 3: Write minimal implementation**

```json
{
  "name": "sendly",
  "private": true,
  "packageManager": "pnpm@10",
  "scripts": {
    "test": "vitest run"
  }
}
```

**Step 4: Run test to verify it passes**

Run: `pnpm vitest run tests/smoke/workspace-layout.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add package.json pnpm-workspace.yaml tsconfig.base.json .gitignore README.md apps packages tests
git commit -m "chore: bootstrap sendly monorepo"
```

### Task 2: Create the shared workbook, status, and setup contracts

**Files:**
- Create: `packages/shared/src/types.ts`
- Create: `packages/shared/src/constants.ts`
- Create: `packages/shared/src/column-contracts.ts`
- Create: `packages/shared/src/config.ts`
- Create: `packages/shared/src/schema-version.ts`
- Create: `packages/shared/src/status.ts`
- Create: `packages/shared/src/log-schema.ts`
- Create: `packages/shared/src/log-privacy.ts`
- Create: `packages/shared/src/index.ts`
- Test: `packages/shared/tests/core-constants.test.ts`
- Test: `packages/shared/tests/column-contracts.test.ts`
- Test: `packages/shared/tests/log-schema.test.ts`
- Test: `packages/shared/tests/schema-version.test.ts`
- Test: `packages/shared/tests/log-privacy.test.ts`

**Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import {
  ADMIN_SHEETS,
  DATA_SHEETS,
  ERROR_LOG_COLUMNS,
  LOG_SAFE_METADATA_FIELDS,
  OPERATION_LOG_REQUIRED_FIELDS,
  PROSPECT_CONFIRMATION_STATUSES,
  PROSPECT_STATUSES,
  REQUIRED_SCRIPT_PROPERTY_KEYS,
  SYSTEM_LOG_COLUMNS,
  WORKBOOK_SCHEMA_VERSION
} from "../src/constants";

describe("constants", () => {
  it("keeps business data and admin tabs in separate workbooks", () => {
    expect(DATA_SHEETS).toEqual(["Referrers", "Prospects"]);
    expect(ADMIN_SHEETS).toContain("Config");
    expect(ADMIN_SHEETS).toContain("Email Settings");
    expect(ADMIN_SHEETS).toContain("Public Config");
    expect(ADMIN_SHEETS).toContain("Submission Ledger");
    expect(ADMIN_SHEETS).not.toContain("Referrers");
    expect(ADMIN_SHEETS).not.toContain("Prospects");
  });

  it("defines the operational property keys and later intake statuses", () => {
    expect(REQUIRED_SCRIPT_PROPERTY_KEYS).toContain("DATA_WORKBOOK_ID");
    expect(REQUIRED_SCRIPT_PROPERTY_KEYS).toContain("ADMIN_WORKBOOK_ID");
    expect(REQUIRED_SCRIPT_PROPERTY_KEYS).toContain("QR_FOLDER_ID");
    expect(REQUIRED_SCRIPT_PROPERTY_KEYS).toContain("LOG_BACKUP_FOLDER_ID");
    expect(PROSPECT_STATUSES).toContain("Throttled");
    expect(PROSPECT_CONFIRMATION_STATUSES).toContain("Pending");
    expect(WORKBOOK_SCHEMA_VERSION).toBeTruthy();
    expect(OPERATION_LOG_REQUIRED_FIELDS).toEqual([
      "Timestamp",
      "Operation Type",
      "Record ID",
      "Status",
      "Error Message"
    ]);
    expect(SYSTEM_LOG_COLUMNS).toEqual([
      "Log ID",
      "Timestamp",
      "Script Name",
      "Status",
      "Rows Processed",
      "Rows Skipped",
      "Errors",
      "Completion Time",
      "Notes"
    ]);
    expect(ERROR_LOG_COLUMNS).toEqual([
      "Timestamp",
      "Script Name",
      "Row Number",
      "Customer ID",
      "Reason"
    ]);
    expect(LOG_SAFE_METADATA_FIELDS).not.toContain("Prospect Email");
    expect(LOG_SAFE_METADATA_FIELDS).not.toContain("Prospect Phone");
  });
});
```

**Step 2: Run test to verify it fails**

Run:

- `pnpm --filter @sendly/shared vitest run packages/shared/tests/core-constants.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/column-contracts.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/log-schema.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/schema-version.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/log-privacy.test.ts`
Expected: FAIL because the shared constants module does not exist.

**Step 3: Write minimal implementation**

Implement shared constants for:

- the exact workbook boundary
- required Script Property keys
- sender and deployment readiness keys
- public-config publication keys
- referrer-index publication keys and freshness limits
- private-writer signature headers, request-age limits, and key-rotation identifiers
- referrer and prospect statuses including `Throttled`
- referral lifecycle statuses including `Link Clicked`
- prospect confirmation statuses
- prospect telemetry fields used for abuse review
- exact column contracts for every required sheet and helper tab, including required headers, allowed optional headers, and privacy-sensitive fields
- workbook schema version identifiers and migration compatibility guards
- append-only log event categories and required log fields
- separate schemas for `System Log`, `Errors`, and append-only operational audit events
- explicit safe-log metadata allowlists so prospect and referrer PII are not copied into logs unless the schema says so
- public web-runtime diagnostic allowlists so request failures remain traceable without copying raw payloads, normalized prospect data, signatures, secrets, or workbook IDs into platform logs

**Step 4: Run test to verify it passes**

Run:

- `pnpm --filter @sendly/shared vitest run packages/shared/tests/core-constants.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/column-contracts.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/log-schema.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/schema-version.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/log-privacy.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add packages/shared
git commit -m "feat: add shared core constants and config"
```

### Task 3: Implement Apps Script setup, onboarding, and persistence

**Files:**
- Create: `apps/gas/src/index.ts`
- Create: `apps/gas/src/properties.ts`
- Create: `apps/gas/src/schema.ts`
- Create: `apps/gas/src/schema-version.ts`
- Create: `apps/gas/src/migrations.ts`
- Create: `apps/gas/src/master-setup.ts`
- Create: `apps/gas/src/triggers.ts`
- Create: `apps/gas/src/logs/backup-system-log.ts`
- Create: `apps/gas/src/backups/backup-operational-artifacts.ts`
- Create: `apps/gas/src/backups/backup-manifest.ts`
- Create: `apps/gas/src/backups/verify-restore-readiness.ts`
- Create: `apps/gas/src/public-config/publish-public-config.ts`
- Create if `snapshot-backed route UX` is enabled later: `apps/gas/src/referrers/publish-referrer-index.ts`
- Create: `apps/gas/src/referrers/validate-import.ts`
- Create: `apps/gas/clasp.json`
- Test: `apps/gas/tests/master-setup.test.ts`
- Test: `apps/gas/tests/workbook-contracts.test.ts`
- Test: `apps/gas/tests/properties.test.ts`
- Test: `apps/gas/tests/triggers.test.ts`
- Test: `apps/gas/tests/snapshot-publication.test.ts`
- Test: `apps/gas/tests/backups.test.ts`
- Test: `apps/gas/tests/schema-migrations.test.ts`
- Test: `apps/gas/tests/referrer-import.test.ts`

**Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { runMasterSetup } from "../src/master-setup";
import { verifyScriptProperties } from "../src/properties";
import { installOperationalTriggers } from "../src/triggers";
import { publishPublicConfig } from "../src/public-config/publish-public-config";
import { publishReferrerIndex } from "../src/referrers/publish-referrer-index";

describe("runMasterSetup", () => {
  it("creates separate data and admin workbooks and persists their IDs", async () => {
    const result = await runMasterSetup({
      parentFolderId: "folder-1"
    } as never);

    expect(result.dataWorkbook.sheetNames).toEqual(["Referrers", "Prospects"]);
    expect(result.adminWorkbook.sheetNames).toContain("Config");
    expect(result.adminWorkbook.sheetNames).toContain("Email Settings");
    expect(result.adminWorkbook.sheetNames).toContain("Public Config");
    expect(result.adminWorkbook.sheetNames).toContain("System Log");
    expect(result.adminWorkbook.sheetNames).toContain("Errors");
    expect(result.adminWorkbook.sheetNames).toContain("Dashboard");
    expect(result.adminWorkbook.sheetNames).toContain("Leaderboard");
    expect(result.adminWorkbook.sheetNames).toContain("Submission Ledger");
    expect(result.savedPropertyKeys).toContain("DATA_WORKBOOK_ID");
    expect(result.savedPropertyKeys).toContain("ADMIN_WORKBOOK_ID");
  });
});

describe("verifyScriptProperties", () => {
  it("fails when required IDs or sender settings are missing", () => {
    const result = verifyScriptProperties({
      DATA_WORKBOOK_ID: "data-id"
    } as never);

    expect(result.ok).toBe(false);
    expect(result.missingKeys).toContain("ADMIN_WORKBOOK_ID");
    expect(result.missingKeys).toContain("SENDER_EMAIL");
  });
});

describe("setup idempotence", () => {
  it("reruns masterSetup without creating duplicate workbook or trigger records", async () => {
    const first = await runMasterSetup({ parentFolderId: "folder-1" } as never);
    const second = await runMasterSetup({ parentFolderId: "folder-1" } as never);

    expect(second.dataWorkbook.id).toBe(first.dataWorkbook.id);
    expect(second.adminWorkbook.id).toBe(first.adminWorkbook.id);
    expect(second.createdTriggerIds).toEqual(first.createdTriggerIds);
  });
});

describe("installOperationalTriggers", () => {
  it("reruns trigger installation without creating duplicate trigger records", async () => {
    const first = await installOperationalTriggers({ existingTriggerIds: [] } as never);
    const second = await installOperationalTriggers({
      existingTriggerIds: first.triggerIds
    } as never);

    expect(second.triggerIds).toEqual(first.triggerIds);
  });
});

describe("snapshot publication", () => {
  it("publishes public config and referrer index snapshots idempotently", async () => {
    const publicConfig = await publishPublicConfig({
      companyName: "Sendly Homes",
      formIntro: "Tell us about your project."
    } as never);
    const first = await publishReferrerIndex({
      referrers: [
        {
          referralToken: "abc123456789def0",
          firstName: "Ava",
          email: "ava@example.com",
          phone: "+15551234567"
        }
      ]
    } as never);
    const second = await publishReferrerIndex({
      referrers: [
        {
          referralToken: "abc123456789def0",
          firstName: "Ava",
          email: "ava@example.com",
          phone: "+15551234567"
        }
      ]
    } as never);

    expect(publicConfig.publishedAt).toBeTruthy();
    expect(second.snapshotHash).toBe(first.snapshotHash);
    expect(second.freshnessToken).toBeTruthy();
    expect(second.allowedFields).not.toContain("email");
    expect(second.allowedFields).not.toContain("phone");
  });
});
```

```ts
import { describe, expect, it } from "vitest";
import { buildBackupManifest } from "../src/backups/backup-manifest";
import { verifyRestoreReadiness } from "../src/backups/verify-restore-readiness";

describe("verifyRestoreReadiness", () => {
  it("fails when workbook or QR backup coverage is missing", () => {
    const manifest = buildBackupManifest({
      dataWorkbookId: "data-1",
      adminWorkbookId: "admin-1",
      qrFolderId: ""
    } as never);

    const result = verifyRestoreReadiness({
      manifest,
      rollbackReference: ""
    } as never);

    expect(result.ok).toBe(false);
    expect(result.missingArtifacts).toContain("qr-assets");
    expect(result.missingReferences).toContain("rollback-reference");
  });
});
```

```ts
import { describe, expect, it } from "vitest";
import { runWorkbookMigrations } from "../src/migrations";
import { validateReferrerImport } from "../src/referrers/validate-import";

describe("runWorkbookMigrations", () => {
  it("applies additive schema changes once and records the upgraded version", async () => {
    const result = await runWorkbookMigrations({
      currentVersion: "1",
      targetVersion: "2"
    } as never);

    expect(result.appliedMigrations).toContain("1-to-2");
    expect(result.finalVersion).toBe("2");
    expect(result.reapplied).toBe(false);
  });
});

describe("validateReferrerImport", () => {
  it("rejects missing required columns and duplicate customer identifiers before link generation starts", () => {
    const result = validateReferrerImport({
      header: ["Customer ID", "First Name", "Email"],
      rows: [
        { customerId: "cust-1", firstName: "Ava", email: "ava@example.com" },
        { customerId: "cust-1", firstName: "Liam", email: "liam@example.com" }
      ]
    } as never);

    expect(result.ok).toBe(false);
    expect(result.errors).toContainEqual(expect.stringMatching(/duplicate customer id/i));
  });
});
```

**Step 2: Run test to verify it fails**

Run:

- `pnpm --filter gas vitest run apps/gas/tests/master-setup.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/workbook-contracts.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/properties.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/triggers.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/snapshot-publication.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/backups.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/schema-migrations.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/referrer-import.test.ts`

Expected: FAIL because the setup and persistence modules do not exist.

**Step 3: Write minimal implementation**

Implement:

- `masterSetup()` to create the Drive folder structure, the business-data workbook, and the admin workbook
- Script Properties persistence for workbook IDs, folder IDs, trigger IDs, sender identity, and deployment prerequisites
- rerun-safe setup flow that preserves workbook IDs, trigger registrations, and snapshot publication state across repeated executions
- admin-workbook creation for `Config`, `Email Settings`, `Public Config`, `System Log`, `Errors`, `Dashboard`, `Leaderboard`, `Submission Ledger`, trigger state, and backup state
- exact header creation and contract assertions for every required sheet and helper tab so setup tests prove more than tab existence
- workbook schema version persistence plus additive migration runners so later sheet changes are explicit and repeatable
- `verifyScriptProperties()` and `resetScriptProperties()` helpers
- onboarding helpers that point operators to `Config`, `Email Settings`, `Public Config`, and referrer import validation steps
- referrer import validation for required columns, duplicate identifiers, invalid email shapes, and row-level operator feedback before token generation starts
- `publishPublicConfig()` to generate a sanitized branding snapshot for the web runtime
- `publishPublicConfig()` idempotence and contract coverage in all cases, plus `publishReferrerIndex()` only if the later public UX gate chooses a snapshot-backed route experience
- regression tests for idempotent trigger installation and public-config publication, with snapshot-publication coverage extended to referrer-index only if that feature is enabled
- contract tests for the published referrer-index snapshot, including allowed fields, freshness metadata, and exclusion of unnecessary PII, only if the feature is enabled
- migration regression tests that prove a workbook can move from an older supported schema version to the current one without losing readability on existing rows or drifting from the shared column contract
- backup-manifest generation that explicitly covers the business-data workbook, admin workbook, QR assets, backup timestamps, and restore references
- restore-readiness verification that fails when coverage, rollback references, or restore prerequisites are missing
- weekly log-backup, pending-confirmation, and operational-backup trigger installation and verification, plus referrer-index publication only if that feature is enabled

**Step 4: Run test to verify it passes**

Run:

- `pnpm --filter gas vitest run apps/gas/tests/master-setup.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/workbook-contracts.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/properties.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/triggers.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/snapshot-publication.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/backups.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/schema-migrations.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/referrer-import.test.ts`

Expected: PASS

**Step 5: Commit**

```bash
git add apps/gas
git commit -m "feat: add setup, onboarding, and property verification"
```

### Checkpoint A: Foundation, setup, and onboarding gate

Use this checkpoint after Tasks 0 through 3.

**Automated verification**

- `pnpm vitest run tests/smoke/workspace-layout.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/core-constants.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/column-contracts.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/log-schema.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/schema-version.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/log-privacy.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/master-setup.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/workbook-contracts.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/properties.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/triggers.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/snapshot-publication.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/backups.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/schema-migrations.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/referrer-import.test.ts`

**Manual verification**

- Run one real `masterSetup()` dry run in a test Google workspace to confirm the automated setup harness matches live Sheets, Drive, and trigger behavior.
- Confirm the client can be onboarded entirely through `Config`, `Email Settings`, and validated referrer import steps without hand-editing code.
- Confirm public prospect intake is still deferred and inactive at this gate.

**Exit criteria**

- Do not call Checkpoint A complete with only schema or folder-existence tests.
- A passing gate requires automated evidence for exact workbook headers, trigger installation, backup readiness, and one end-to-end setup dry run in a real Google workspace. If `snapshot-backed route UX` is enabled, include snapshot publication evidence too.
- Backup and restore readiness must be machine-checked at this gate even though the live dry run remains a release-step later.

**How to test**

Follow `docs/runbooks/testing-guide.md`, section `Checkpoint A`.

### Task 4: Implement the internal referral token, link, and logging engine

**Files:**
- Create: `apps/gas/src/referrers/generate-token.ts`
- Create: `apps/gas/src/referrers/generate-links.ts`
- Create: `apps/gas/src/referrers/batch-cursor.ts`
- Create: `apps/gas/src/referrers/record-click.ts` only if click tracking is enabled later
- Create: `apps/gas/src/logs/append-system-log.ts`
- Create: `apps/gas/src/logs/append-error-log.ts`
- Test: `apps/gas/tests/referral-ops.test.ts`

**Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { generateReferralToken, processReferrerBatch } from "../src/referrers/generate-links";

describe("processReferrerBatch", () => {
  it("uses strong tokens, skips processed rows, and stores a resume cursor", async () => {
    const result = await processReferrerBatch({
      rows: [
        { referrerId: "1", processed: true },
        { referrerId: "2", processed: false }
      ],
      cursor: 0
    } as never);

    expect(generateReferralToken().length).toBeGreaterThanOrEqual(16);
    expect(result.generatedCount).toBe(1);
    expect(result.skippedProcessedCount).toBe(1);
    expect(result.nextCursor).toBeGreaterThan(0);
    expect(result.logEntry.operationType).toBe("GenerateReferralLinks");
    expect(result.logEntry.recordId).toBeTruthy();
    expect(result.logEntry.status).toBeTruthy();
  });

  it("retries token generation when a collision is detected", async () => {
    const result = await processReferrerBatch({
      rows: [{ referrerId: "3", processed: false, existingToken: "collision" }],
      cursor: 0,
      collisionSequence: ["collision", "unique-token"]
    } as never);

    expect(result.generatedCount).toBe(1);
    expect(result.collisionRetries).toBeGreaterThanOrEqual(1);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `pnpm --filter gas vitest run apps/gas/tests/referral-ops.test.ts`
Expected: FAIL because the token, cursor, and logging modules do not exist.

**Step 3: Write minimal implementation**

Implement:

- cryptographically strong, unguessable token generation
- collision checks before assignment
- `Processed` or equivalent safety flags so reruns do not overwrite or duplicate generated links
- batch cursor storage so long runs can resume safely after six-minute time limits
- publication or refresh of the read-only referrer-index snapshot after token changes only if snapshot-backed route UX is enabled
- append-only system and error logging for success, skip, retry, and failure outcomes, including timestamp, operation type, record ID, status, useful error details, and full `System Log` run metrics such as rows processed, rows skipped, errors, and completion time
- safe-log enforcement so row-level error details remain traceable without copying unnecessary referrer or prospect PII into `System Log` or `Errors`
- lightweight click-event recording that can support the `Link Clicked` lifecycle state later without changing the data boundary, only if that optional feature is enabled
- explicit collision-handling regression coverage so token generation remains safe under low-probability duplicate token events

**Step 4: Run test to verify it passes**

Run: `pnpm --filter gas vitest run apps/gas/tests/referral-ops.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add apps/gas
git commit -m "feat: add strong token and referral link engine"
```

### Task 5: Implement QR generation, safe welcome sends, and internal health views

**Files:**
- Create: `apps/gas/src/qr/generate-qr.ts`
- Create: `apps/gas/src/qr/store-qr-asset.ts`
- Create: `apps/gas/src/qr/retry-policy.ts`
- Create: `apps/gas/src/email/render-template.ts`
- Create: `apps/gas/src/email/send-welcome.ts`
- Create: `apps/gas/src/dashboard/recompute-referrer-metrics.ts`
- Test: `apps/gas/tests/referrer-admin.test.ts`
- Test: `apps/gas/tests/qr-resilience.test.ts`

**Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { sendWelcomeBatch } from "../src/email/send-welcome";
import { renderTemplate } from "../src/email/render-template";

describe("sendWelcomeBatch", () => {
  it("stores QR assets by category, writes shareable links, and does not resend completed welcomes", async () => {
    const result = await sendWelcomeBatch({
      rows: [
        {
          referrerId: "1",
          category: "Realtor Partners",
          welcomeEmailSent: true
        },
        {
          referrerId: "2",
          category: "Standard Customers",
          welcomeEmailSent: false
        }
      ]
    } as never);

    expect(result.sentCount).toBe(1);
    expect(result.skippedAlreadySentCount).toBe(1);
    expect(result.generatedQrFolders).toContain("Realtor Partners");
    expect(result.shareableQrLinksWritten).toBe(1);
  });
});

describe("template merge behavior", () => {
  it("renders merge tags for welcome and confirmation emails without leaving raw placeholders behind", async () => {
    const rendered = await renderTemplate({
      subjectTemplate: "Welcome, {{referrer_first_name}}",
      bodyTemplate: "Hello {{referrer_first_name}} from {{company_name}}",
      variables: {
        referrer_first_name: "Ava",
        company_name: "Sendly Homes"
      }
    } as never);

    expect(rendered.subject).toContain("Ava");
    expect(rendered.body).toContain("Sendly Homes");
    expect(rendered.body).not.toContain("{{");
  });
});
```

```ts
import { describe, expect, it } from "vitest";
import { runQrBatch } from "../src/qr/generate-qr";

describe("runQrBatch", () => {
  it("retries with backoff, falls back across providers, preserves processed state, and logs provider failures", async () => {
    const result = await runQrBatch({
      rows: [{ referrerId: "1", qrProcessed: false }],
      cursor: 0
    } as never);

    expect(result.retried).toBe(true);
    expect(result.usedFallbackProvider).toBe(true);
    expect(result.nextCursor).toBeGreaterThanOrEqual(0);
    expect(result.loggedFailureCounts).toBe(true);
  });
});
```

**Step 2: Run test to verify it fails**

Run:

- `pnpm --filter gas vitest run apps/gas/tests/referrer-admin.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/qr-resilience.test.ts`
Expected: FAIL because the QR, email, and dashboard modules do not exist.

**Step 3: Write minimal implementation**

Implement:

- QR generation with explicit primary and fallback providers
- exponential backoff and bounded retry behavior before marking a QR attempt failed
- QR asset storage grouped by referrer category
- shareable QR link persistence back to `Referrers`
- processed-flag and resume-cursor safety for QR generation as well as welcome-email delivery
- welcome-email safety checks so already-sent rows, invalid addresses, and quota exhaustion are handled without duplicate sends
- template-merge regression coverage so both welcome and prospect-confirmation content prove merge tags are substituted before delivery from `Email Settings`
- append-only logs for send attempts, skips, retries, provider failures, and quota or time-limit exits
- an internal dashboard limited to setup and referrer-engine health such as imported rows, links generated, QR coverage, welcomes sent, failed rows, and last run time

**Step 4: Run test to verify it passes**

Run:

- `pnpm --filter gas vitest run apps/gas/tests/referrer-admin.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/qr-resilience.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add apps/gas
git commit -m "feat: add QR delivery and referrer setup health"
```

### Checkpoint B: Internal referrer engine ready

Use this checkpoint after Tasks 4 and 5. This is the first delivery gate for the client.

**Automated verification**

- `pnpm --filter gas vitest run apps/gas/tests/referral-ops.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/referrer-admin.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/qr-resilience.test.ts`

**Manual verification**

- Run one live-like mixed referrer batch in a non-production workspace to confirm Drive asset storage, shareable QR links, and one welcome-email pass behave the same way as the automated fixtures.
- Review the internal dashboard in the real sheet UI and confirm it is based on referrer setup state, not prospect intake state.

**Exit criteria**

- A single happy-path token or email test is not enough.
- Checkpoint B requires automated rerun-safety proof, resume behavior proof, quota or time-limit coverage, QR fallback coverage, and merge-template coverage in addition to one non-production live integration pass.

**How to test**

Follow `docs/runbooks/testing-guide.md`, section `Checkpoint B`.

### Task 6: Scaffold the public `Next.js` application

Before starting Task 6, make and document a go/no-go decision for two optional UX features:

- `snapshot-backed route UX`
- click tracking

Recommendation: default both to `off` unless the business needs clean route-level UX checks or explicit click lifecycle signals in Phase 1. Record the decision in `docs/runbooks/verification-matrix.md`. If either feature remains `off`, skip its files, tests, and checkpoint requirements below rather than carrying unused surface area.

**Files:**
- Create: `apps/web/next.config.ts`
- Create: `apps/web/tsconfig.json`
- Create: `apps/web/app/layout.tsx`
- Create: `apps/web/app/page.tsx`
- Create: `apps/web/app/api/health/route.ts`
- Create: `apps/web/src/config.ts`
- Create: `apps/web/src/public-config.ts`
- Create: `apps/web/src/referrer-index.ts` if `snapshot-backed route UX` is enabled
- Create: `apps/web/src/logging/safe-request-log.ts`
- Test: `apps/web/tests/health-route.test.ts`
- Test: `apps/web/tests/runtime-log-redaction.test.ts`

**Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { GET } from "../app/api/health/route";

describe("GET /api/health", () => {
  it("returns ok without exposing private workbook identifiers", async () => {
    const response = await GET();
    const json = await response.json();
    expect(response.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(Object.keys(json)).not.toContain("dataWorkbookId");
  });
});
```

**Step 2: Run test to verify it fails**

Run:

- `pnpm --filter web vitest run apps/web/tests/health-route.test.ts`
- `pnpm --filter web vitest run apps/web/tests/runtime-log-redaction.test.ts`
Expected: FAIL because the app route does not exist.

**Step 3: Write minimal implementation**

Scaffold the public app, environment loading, sanitized public-config loading, optional read-only referrer-index loading, health route, and structured runtime log redaction helpers. Keep the surface branded but minimal. Do not add public admin screens or direct access to raw admin sheets or Google Apps Script URLs.

**Step 4: Run test to verify it passes**

Run:

- `pnpm --filter web vitest run apps/web/tests/health-route.test.ts`
- `pnpm --filter web vitest run apps/web/tests/runtime-log-redaction.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add apps/web
git commit -m "feat: scaffold public web app"
```

### Task 7: Add the shared submission contracts and branded intake form

**Files:**
- Create: `packages/shared/src/submission-schema.ts`
- Create: `packages/shared/src/normalize.ts`
- Create: `packages/shared/src/submission-policy.ts`
- Modify: `packages/shared/src/index.ts`
- Create: `apps/web/app/ref/[token]/page.tsx`
- Create: `apps/web/app/ref/[token]/ReferralForm.tsx`
- Create: `apps/web/app/globals.css`
- Create: `apps/web/src/request-metadata.ts`
- Test: `packages/shared/tests/submission-schema.test.ts`
- Test: `apps/web/tests/referral-form.test.tsx`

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
      comments: "Looking for a quote"
    });

    expect(result.success).toBe(false);
    expect(sanitizeSpreadsheetText("=2+2")).not.toBe("=2+2");
  });
});
```

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ReferralForm from "../app/ref/[token]/ReferralForm";

describe("ReferralForm", () => {
  it("renders required intake fields, branding, the token, and anti-bot controls", () => {
    render(
      <ReferralForm
        referralToken="abc123456789def0"
        publicConfig={{ companyName: "Sendly Homes", formIntro: "Tell us about your project." } as never}
      />
    );

    expect(screen.getByText(/sendly homes/i)).toBeInTheDocument();
    expect(screen.getByText(/tell us about your project/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/first name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/last name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/phone/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/property address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/comments/i)).toBeInTheDocument();
    expect(screen.getByDisplayValue("abc123456789def0")).toBeInTheDocument();
    expect(screen.getByLabelText(/website/i)).toHaveAttribute("tabindex", "-1");
  });
});
```

**Step 2: Run tests to verify they fail**

Run:

- `pnpm --filter @sendly/shared vitest run packages/shared/tests/submission-schema.test.ts`
- `pnpm --filter web vitest run apps/web/tests/referral-form.test.tsx`

Expected: FAIL because the submission schema and form components do not exist.

**Step 3: Write minimal implementation**

Implement the branded referral route, request schemas, normalization helpers, shared submission-policy helpers, request-telemetry helpers, and formula-injection sanitization for all free-text fields. Load only the sanitized `Public Config` snapshot for branding and use a read-only referrer-index snapshot only if the optional UX gate enabled it. Keep the form limited to public intake. Do not add prospect funnel reporting to the public app.

**Step 4: Run tests to verify they pass**

Run:

- `pnpm --filter @sendly/shared vitest run packages/shared/tests/submission-schema.test.ts`
- `pnpm --filter web vitest run apps/web/tests/referral-form.test.tsx`

Expected: PASS

**Step 5: Commit**

```bash
git add packages/shared apps/web
git commit -m "feat: add submission contracts and intake form"
```

### Task 8: Implement secure submission orchestration, private append writing, and append-only prospect logging

**Files:**
- Create: `apps/web/app/api/referrals/submit/route.ts`
- Create: `apps/web/app/api/referrals/click/route.ts` only if click tracking is enabled
- Create: `apps/web/src/security/bot-check.ts`
- Create: `apps/web/src/security/request-guards.ts`
- Create: `apps/web/src/internal/private-append-client.ts`
- Create: `apps/web/src/services/submit-prospect.ts`
- Create: `apps/web/src/services/record-referral-click.ts` only if click tracking is enabled
- Create: `apps/gas/src/prospects/record-submission.ts`
- Create: `apps/gas/src/prospects/verify-private-writer-request.ts`
- Create: `apps/gas/src/prospects/submission-ledger.ts`
- Create: `apps/gas/src/prospects/send-pending-confirmations.ts`
- Test: `apps/web/tests/submission-route.validation.test.ts`
- Test: `apps/web/tests/intake-policy.test.ts`
- Test: `apps/web/tests/request-guards.test.ts`
- Test: `apps/web/tests/referral-click.test.ts` if click tracking is enabled
- Test: `apps/web/tests/private-append-auth.test.ts`
- Test: `apps/gas/tests/submission-ledger.test.ts`
- Test: `apps/gas/tests/private-writer-auth.test.ts`
- Test: `apps/gas/tests/record-submission.policy.test.ts`
- Test: `apps/gas/tests/record-submission.replay.test.ts`
- Test: `apps/gas/tests/record-submission.concurrency.test.ts`
- Test: `apps/gas/tests/pending-confirmations.test.ts`

**Step 1: Write the failing tests**

```ts
import { describe, expect, it } from "vitest";
import { POST } from "../app/api/referrals/submit/route";

describe("POST /api/referrals/submit", () => {
  it("rejects an unknown token before a prospect row is appended", async () => {
    const request = new Request("http://localhost/api/referrals/submit", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        referralToken: "badtoken12345678",
        firstName: "Ava",
        lastName: "Stone",
        email: "ava@example.com"
      })
    });

    const response = await POST(request);
    expect(response.status).toBe(404);
  });
});
```

```ts
import { describe, expect, it } from "vitest";
import { evaluateSubmissionPolicy } from "@sendly/shared";

describe("evaluateSubmissionPolicy", () => {
  it("marks a repeat submission inside the throttle window as Throttled and suppresses confirmation email", () => {
    const result = evaluateSubmissionPolicy({
      existingProspects: [
        {
          normalizedEmail: "ava@example.com",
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
    } as never);

    expect(result.status).toBe("Throttled");
    expect(result.sendConfirmation).toBe(false);
  });
});
```

```ts
import { describe, expect, it } from "vitest";
import { enforceRequestGuards } from "../src/security/request-guards";

describe("enforceRequestGuards", () => {
  it("rejects disallowed origins, oversize payloads, and rate-limited callers before writer delegation", async () => {
    const result = await enforceRequestGuards({
      origin: "https://evil.example.com",
      contentLength: 100000,
      clientKey: "ip-hash-1"
    } as never);

    expect(result.allowed).toBe(false);
    expect(result.reasons).toEqual(
      expect.arrayContaining(["origin-not-allowed", "payload-too-large"])
    );
  });
});
```

```ts
import { describe, expect, it } from "vitest";
import { signPrivateAppendRequest } from "../src/internal/private-append-client";

describe("signPrivateAppendRequest", () => {
  it("adds timestamped signature metadata for the private writer contract", async () => {
    const signed = await signPrivateAppendRequest({
      body: { referralToken: "abc123456789def0" },
      secret: "top-secret"
    } as never);

    expect(signed.headers["x-sendly-signature"]).toBeTruthy();
    expect(signed.headers["x-sendly-timestamp"]).toBeTruthy();
    expect(signed.headers["x-sendly-key-id"]).toBeTruthy();
  });
});
```

```ts
import { describe, expect, it } from "vitest";
import { POST } from "../app/api/referrals/click/route";

describe("POST /api/referrals/click", () => {
  it("records a valid click event without blocking page rendering", async () => {
    const request = new Request("http://localhost/api/referrals/click", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ referralToken: "abc123456789def0" })
    });

    const response = await POST(request);
    expect(response.status).toBe(202);
  });
});
```

```ts
import { describe, expect, it } from "vitest";
import { recordSubmission } from "../src/prospects/record-submission";

describe("recordSubmission", () => {
  it("reserves an idempotency key, appends once, and queues confirmation for an accepted submission", async () => {
    const result = await recordSubmission({
      idempotencyKey: "k1",
      sourceIpHash: "ip-hash-1",
      deviceSignature: "device-1",
      requestFingerprint: "fp-1",
      duplicateChecks: {
        email: false,
        phone: false,
        address: false,
        household: false
      }
    } as never);

    expect(result.prospectRowsCreated).toBe(1);
    expect(result.logRowsCreated).toBe(1);
    expect(result.confirmationStatus).toBe("Pending");
    expect(result.replayed).toBe(false);
  });

  it("returns the recorded duplicate or replay outcome instead of appending another prospect row", async () => {
    const first = await recordSubmission({
      idempotencyKey: "k-duplicate",
      sourceIpHash: "ip-hash-2",
      deviceSignature: "device-2",
      requestFingerprint: "fp-2"
    } as never);
    const replay = await recordSubmission({
      idempotencyKey: "k-duplicate",
      sourceIpHash: "ip-hash-2",
      deviceSignature: "device-2",
      requestFingerprint: "fp-2"
    } as never);

    expect(first.prospectRowsCreated).toBe(1);
    expect(replay.prospectRowsCreated).toBe(0);
    expect(replay.replayed).toBe(true);
  });
});
```

```ts
import { describe, expect, it } from "vitest";
import { recordSubmission } from "../src/prospects/record-submission";

describe("recordSubmission policy authority", () => {
  it("reruns duplicate and throttle evaluation inside the private writer against live prospect state", async () => {
    const result = await recordSubmission({
      idempotencyKey: "k2",
      throttleHours: 24,
      liveProspects: [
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
      }
    } as never);

    expect(result.status).toBe("Throttled");
    expect(result.sendConfirmation).toBe(false);
    expect(result.policyAuthority).toBe("private-writer");
  });
});
```

```ts
import { describe, expect, it } from "vitest";
import { sendPendingProspectConfirmations } from "../src/prospects/send-pending-confirmations";

describe("sendPendingProspectConfirmations", () => {
  it("delivers queued confirmations only when the internal batch runs and renders templates from Email Settings", async () => {
    const result = await sendPendingProspectConfirmations({
      rows: [{ submissionId: "sub-1", confirmationStatus: "Pending" }],
      emailSettings: {
        subjectTemplate: "Thanks, {{prospect_first_name}}",
        bodyTemplate: "Hello {{prospect_first_name}} from {{company_name}}"
      }
    } as never);

    expect(result.sentCount).toBe(1);
    expect(result.updatedRows[0].confirmationStatus).toBe("Sent");
    expect(result.renderedMessages[0].subject).toContain("Thanks");
    expect(result.renderedMessages[0].body).not.toContain("{{");
  });
});
```

```ts
import { describe, expect, it } from "vitest";
import { verifyPrivateWriterRequest } from "../src/prospects/verify-private-writer-request";

describe("verifyPrivateWriterRequest", () => {
  it("rejects stale or invalid signatures before any sheet write happens", () => {
    const result = verifyPrivateWriterRequest({
      headers: {
        "x-sendly-signature": "bad",
        "x-sendly-timestamp": "2000-01-01T00:00:00.000Z",
        "x-sendly-key-id": "current"
      },
      body: "{}"
    } as never);

    expect(result.ok).toBe(false);
  });
});
```

**Step 2: Run tests to verify they fail**

Run:

- `pnpm --filter web vitest run apps/web/tests/submission-route.validation.test.ts`
- `pnpm --filter web vitest run apps/web/tests/intake-policy.test.ts`
- `pnpm --filter web vitest run apps/web/tests/request-guards.test.ts`
- `pnpm --filter web vitest run apps/web/tests/referral-click.test.ts` if click tracking is enabled
- `pnpm --filter web vitest run apps/web/tests/private-append-auth.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/submission-ledger.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/private-writer-auth.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/record-submission.policy.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/record-submission.replay.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/record-submission.concurrency.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/pending-confirmations.test.ts`
- browser E2E coverage for invalid token, duplicate submission, throttled submission, rate-limited submission, confirmation suppression, and queued confirmation delivery

Expected: FAIL because the submission route, private append client, and internal submission writer do not exist.

**Step 3: Write minimal implementation**

Implement:

- format-level token rejection in the public API before internal write attempts where possible
- allowed-origin enforcement, payload-size limits, and rate-limit guards in the public API before private-writer delegation
- formula-injection sanitization, normalization, and request-telemetry capture before storage
- shared duplicate checks on email, phone, address, and household
- shared configurable throttle windows
- `Throttled` status persistence for accepted-but-suppressed submissions
- structured redacted request logging so failed or rejected requests remain diagnosable without storing raw payloads, normalized prospect data, signatures, secrets, or workbook IDs in Vercel logs
- a signed private append client from `apps/web` to the internal writer using timestamp, key identifier, and body signature headers
- internal writer request verification before any lookup or write, including signature validation, timestamp skew enforcement, and support for active or next secret during rotation
- authoritative referral-token validation in the internal writer against live `Referrers` data before any prospect row is appended
- authoritative duplicate and throttle evaluation in the internal writer against live `Prospects` data after acquiring the write lock, so web-side policy checks are never the final write decision
- lightweight click-event recording for `Link Clicked` lifecycle support without blocking page loads, only if click tracking is enabled
- internal writer logic that uses Apps Script `LockService` and the `Submission Ledger` helper tab to reserve idempotency keys, assign submission IDs, append exactly one prospect row plus one log row, and return the prior recorded outcome for replays
- deterministic handling for near-concurrent submissions with different idempotency keys so the locked writer still produces one canonical policy outcome per request without relying on the web tier
- replay, concurrency, stale-signature, rotated-secret, and retry-after-timeout fixtures so the most failure-prone write-path behaviors are tested deterministically instead of by manual repetition
- `Confirmation Status = Pending` for accepted non-throttled rows
- confirmation-email suppression for throttled or rejected cases
- `sendPendingProspectConfirmations()` for internal queued delivery that does not block the public response and renders subject/body templates from `Email Settings`
- append-only logging for valid, invalid, duplicate, throttled, replayed, click, and failed attempts with required audit fields and safe-log allowlists
- safe time-limit and retry handling so duplicate prospect rows are not created and replayed requests return the original outcome
- browser and API regression coverage for invalid-token, duplicate, throttled, rate-limited, queued-confirmation, confirmation-suppression, and runtime-log-redaction flows

**Step 4: Run tests to verify they pass**

Run:

- `pnpm --filter web vitest run apps/web/tests/submission-route.validation.test.ts`
- `pnpm --filter web vitest run apps/web/tests/intake-policy.test.ts`
- `pnpm --filter web vitest run apps/web/tests/request-guards.test.ts`
- `pnpm --filter web vitest run apps/web/tests/referral-click.test.ts` if click tracking is enabled
- `pnpm --filter web vitest run apps/web/tests/private-append-auth.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/submission-ledger.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/private-writer-auth.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/record-submission.policy.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/record-submission.replay.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/record-submission.concurrency.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/pending-confirmations.test.ts`
- `pnpm --filter web vitest run apps/web/tests/runtime-log-redaction.test.ts`

Expected: PASS

**Step 5: Commit**

```bash
git add apps/web apps/gas packages/shared
git commit -m "feat: add safe prospect intake and private append writer"
```

### Checkpoint C: Public intake activation

Use this checkpoint after Tasks 6 through 8.

**Automated verification**

- `pnpm --filter web vitest run apps/web/tests/health-route.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/submission-schema.test.ts`
- `pnpm --filter web vitest run apps/web/tests/referral-form.test.tsx`
- `pnpm --filter web vitest run apps/web/tests/submission-route.validation.test.ts`
- `pnpm --filter web vitest run apps/web/tests/intake-policy.test.ts`
- `pnpm --filter web vitest run apps/web/tests/request-guards.test.ts`
- `pnpm --filter web vitest run apps/web/tests/referral-click.test.ts` if click tracking is enabled
- `pnpm --filter web vitest run apps/web/tests/private-append-auth.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/submission-ledger.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/private-writer-auth.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/record-submission.policy.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/record-submission.replay.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/record-submission.concurrency.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/pending-confirmations.test.ts`

**Manual verification**

- Run one live-like accepted submission against the preview or staging environment and confirm `Confirmation Status = Pending` is created, then confirm the internal confirmation job can deliver it without requiring the original request to stay open.
- Confirm the preview or staging deployment uses the sanitized `Public Config` snapshot and does not expose raw workbook IDs.

**Exit criteria**

- Do not call Checkpoint C complete with only one valid submission test.
- A passing gate requires automated evidence for invalid-token rejection, allowed-origin enforcement, payload-size guards, rate limiting, authoritative writer-side throttle or duplicate behavior, replay handling, near-concurrent write handling, pending-confirmation queueing, and append-only logging behavior.
- A passing gate also requires evidence for private-writer authentication, secret rotation behavior, stale-signature rejection, and web-runtime log redaction. If click tracking is enabled, require evidence that click capture does not couple to request-path success.

**How to test**

Follow `docs/runbooks/testing-guide.md`, section `Checkpoint C`.

### Task 9: Implement later Phase 1 prospect operations, suspicious-referral review, and derived reporting

**Files:**
- Create: `apps/gas/src/dashboard/recompute-funnel-metrics.ts`
- Create: `apps/gas/src/dashboard/recompute-leaderboard.ts`
- Create: `apps/gas/src/prospects/manual-attribution.ts`
- Create: `apps/gas/src/prospects/record-status-event.ts`
- Create: `apps/gas/src/prospects/update-status.ts`
- Create: `apps/gas/src/prospects/review-suspicious-referrals.ts`
- Test: `apps/gas/tests/manual-attribution.test.ts`
- Test: `apps/gas/tests/status-transitions.test.ts`
- Test: `apps/gas/tests/status-event-audit.test.ts`
- Test: `apps/gas/tests/reporting-refresh.test.ts`
- Test: `apps/gas/tests/prospect-ops.test.ts`

**Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { applyManualAttribution } from "../src/prospects/manual-attribution";
import { updateProspectStatus } from "../src/prospects/update-status";
import { recomputeLeaderboard } from "../src/dashboard/recompute-leaderboard";
import { reviewSuspiciousReferral } from "../src/prospects/review-suspicious-referrals";

describe("applyManualAttribution", () => {
  it("appends an attribution audit event instead of silently overwriting history", async () => {
    const result = await applyManualAttribution({
      submissionId: "sub-1",
      referrerId: "ref-1",
      reason: "phone follow-up"
    } as never);

    expect(result.updated).toBe(true);
    expect(result.auditRowsCreated).toBe(1);
  });
});

describe("updateProspectStatus", () => {
  it("rejects invalid pipeline transitions and timestamps valid lifecycle changes", async () => {
    await expect(
      updateProspectStatus({
        submissionId: "sub-1",
        from: "Won",
        to: "New"
      } as never)
    ).rejects.toThrow(/invalid transition/i);

    const result = await updateProspectStatus({
      submissionId: "sub-1",
      from: "Qualified",
      to: "Won"
    } as never);

    expect(result.changedAt).toBeTruthy();
    expect(result.auditRowsCreated).toBe(1);
  });
});

describe("recomputeLeaderboard", () => {
  it("derives leaderboard results from source records instead of hidden sheet formulas", async () => {
    const result = await recomputeLeaderboard({
      referrers: [{ referrerId: "ref-1", referralCount: 2, convertedCount: 1 }]
    } as never);

    expect(result.rowsWritten).toBeGreaterThan(0);
    expect(result.sourceOfTruth).toBe("source-records");
  });
});

describe("reviewSuspiciousReferral", () => {
  it("flags suspicious duplicate patterns without mutating historical log rows", () => {
    const result = reviewSuspiciousReferral({
      sourceIpHash: "ip-hash-1",
      deviceSignature: "device-1",
      requestFingerprint: "fp-1",
      ipBurstCount: 4,
      householdRepeatCount: 3
    } as never);

    expect(result.flagged).toBe(true);
    expect(result.requiresManualReview).toBe(true);
  });
});
```

**Step 2: Run test to verify it fails**

Run:

- `pnpm --filter gas vitest run apps/gas/tests/manual-attribution.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/status-transitions.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/status-event-audit.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/reporting-refresh.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/prospect-ops.test.ts`
Expected: FAIL because the later prospect-ops modules do not exist.

**Step 3: Write minimal implementation**

Implement:

- manual attribution with append-only audit rows
- controlled prospect status transitions driven by one shared transition table so workflow logic and tests cannot drift
- append-only lifecycle and status-event recording with timestamps for `Link Clicked`, `Lead Submitted`, `Qualified`, `Converted`, and `Lost` changes
- suspicious-referral review controls for repeated patterns derived from `Source IP Hash`, `Device Signature`, `Request Fingerprint`, and household history
- later Phase 1 funnel metrics and leaderboard refreshes derived from source records after intake is active, including link-click lifecycle data and audit-safe log events

**Step 4: Run test to verify it passes**

Run:

- `pnpm --filter gas vitest run apps/gas/tests/manual-attribution.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/status-transitions.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/status-event-audit.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/reporting-refresh.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/prospect-ops.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add apps/gas
git commit -m "feat: add later prospect ops and review controls"
```

### Checkpoint D: Later Phase 1 prospect operations gate

Use this checkpoint after Task 9.

**Automated verification**

- `pnpm --filter @sendly/shared vitest run packages/shared/tests/schema-version.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/log-privacy.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/schema-migrations.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/referrer-import.test.ts`
- `pnpm --filter web vitest run apps/web/tests/request-guards.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/manual-attribution.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/status-transitions.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/status-event-audit.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/reporting-refresh.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/prospect-ops.test.ts`

**Manual verification**

- Run one seeded intake-like attribution and status-transition walkthrough against a real workbook and confirm the automated audit-event expectations match live sheet behavior.

**Exit criteria**

- Checkpoint D is not complete until automated suites prove manual attribution, status-transition rules, append-only status events, suspicious-review handling, and derived reporting against seeded intake-like data rather than only isolated helper functions.
- Checkpoint D is not complete until lifecycle timestamping is proven for valid transitions in automation and then spot-checked once in a real workbook walkthrough.

**How to test**

Follow `docs/runbooks/testing-guide.md`, section `Checkpoint D`.

### Task 10: Add integration, E2E, smoke tests, and launch runbooks

**Files:**
- Create: `tests/helpers/scenario-builders.ts`
- Create: `tests/helpers/fake-clock.ts`
- Create: `tests/helpers/fake-lock-service.ts`
- Create: `tests/helpers/fake-workbook-store.ts`
- Create: `tests/helpers/fake-qr-provider.ts`
- Create: `tests/helpers/fake-mailer.ts`
- Create: `tests/integration/submission-flow.test.ts`
- Create: `tests/integration/setup-rerun-contracts.test.ts`
- Create: `tests/integration/backup-restore-readiness.test.ts`
- Create: `tests/e2e/referral-submission.spec.ts`
- Create: `tests/smoke/post-deploy-smoke.test.ts`
- Create: `docs/runbooks/business-onboarding.md`
- Create: `docs/runbooks/vercel-deployment.md`
- Create: `docs/runbooks/apps-script-deployment.md`
- Create: `docs/runbooks/backup-and-recovery.md`
- Create: `docs/runbooks/manual-testing-checklist.md`
- Create: `docs/runbooks/testing-guide.md`
- Modify: `docs/runbooks/verification-matrix.md`

**Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { runSubmissionFlow } from "./helpers/submission-flow";

describe("submission flow", () => {
  it("writes one prospect row and one log row for a valid submission", async () => {
    const result = await runSubmissionFlow({ scenario: "valid" });

    expect(result.prospectRowsCreated).toBe(1);
    expect(result.logRowsCreated).toBe(1);
    expect(result.confirmationStatus).toBe("Pending");
  });

  it("suppresses confirmation email for a throttled submission but still logs it", async () => {
    const result = await runSubmissionFlow({ scenario: "throttled" });

    expect(result.status).toBe("Throttled");
    expect(result.confirmationSent).toBe(false);
    expect(result.logRowsCreated).toBe(1);
  });

  it("delivers a queued confirmation only when the internal confirmation batch runs", async () => {
    const result = await runSubmissionFlow({ scenario: "validThenConfirmationBatch" });

    expect(result.confirmationStatusBeforeBatch).toBe("Pending");
    expect(result.confirmationStatusAfterBatch).toBe("Sent");
  });
});
```

```ts
import { describe, expect, it } from "vitest";
import { runSubmissionFlow } from "./helpers/submission-flow";

describe("browser submission regressions", () => {
  it("covers invalid token, duplicate submission, throttled submission, rate-limited submission, and confirmation suppression flows", async () => {
    const invalid = await runSubmissionFlow({ scenario: "invalidToken" });
    const duplicate = await runSubmissionFlow({ scenario: "duplicate" });
    const throttled = await runSubmissionFlow({ scenario: "throttled" });
    const rateLimited = await runSubmissionFlow({ scenario: "rateLimited" });
    const queued = await runSubmissionFlow({ scenario: "validThenConfirmationBatch" });

    expect(invalid.status).toBe(404);
    expect(duplicate.status).toBe("Duplicate");
    expect(throttled.status).toBe("Throttled");
    expect(rateLimited.status).toBe(429);
    expect(queued.confirmationStatusBeforeBatch).toBe("Pending");
    expect(queued.confirmationStatusAfterBatch).toBe("Sent");
  });
});
```

```ts
import { describe, expect, it } from "vitest";
import { verifyBackupReadiness } from "./helpers/backup-readiness";

describe("backup and restore readiness", () => {
  it("verifies the manifest covers the data workbook, admin workbook, QR assets, and restore references", async () => {
    const result = await verifyBackupReadiness();

    expect(result.manifest.artifacts).toEqual(
      expect.arrayContaining(["data-workbook", "admin-workbook", "qr-assets"])
    );
    expect(result.restoreReady).toBe(true);
  });
});
```

**Step 2: Run test to verify it fails**

Run:

- `pnpm --filter gas vitest run apps/gas/tests/manual-attribution.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/status-transitions.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/reporting-refresh.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/prospect-ops.test.ts`
- `pnpm vitest run tests/integration/submission-flow.test.ts`
- `pnpm vitest run tests/integration/setup-rerun-contracts.test.ts`
- `pnpm vitest run tests/integration/backup-restore-readiness.test.ts`
- `pnpm playwright test tests/e2e/referral-submission.spec.ts`
- `pnpm vitest run tests/smoke/post-deploy-smoke.test.ts`
- `pnpm playwright test tests/e2e/referral-submission.spec.ts --grep "invalid token|duplicate submission|throttled submission|rate limited submission|confirmation suppression|queued confirmation"`

Expected: FAIL because the later intake operations and release verification coverage do not exist.

**Step 3: Write minimal implementation**

Replace placeholder coverage with real mocked flows, add reusable fixture helpers for workbook state, lock behavior, QR providers, mail delivery, and time control, add browser coverage for the public submission journey including rate limiting and request-guard behavior, add setup-rerun integration coverage for workbook contracts, add a post-deploy smoke test for health and synthetic submission checks, promote backup coverage and restore readiness into executable integration checks, and document exact business onboarding, referrer import validation, workbook migration expectations, log-privacy boundaries, Vercel deployment, Apps Script deployment, custom domain and TLS, sender identity, SPF/DKIM/DMARC, public-config publication, suspicious-referral review, backup and restore, rollback steps, and a requirement-to-test verification matrix.

**Step 4: Run test to verify it passes**

Run:

- `pnpm --filter gas vitest run apps/gas/tests/manual-attribution.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/status-transitions.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/reporting-refresh.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/prospect-ops.test.ts`
- `pnpm vitest run tests/integration/submission-flow.test.ts`
- `pnpm vitest run tests/integration/setup-rerun-contracts.test.ts`
- `pnpm vitest run tests/integration/backup-restore-readiness.test.ts`
- `pnpm playwright test tests/e2e/referral-submission.spec.ts`
- `pnpm vitest run tests/smoke/post-deploy-smoke.test.ts`

Expected: PASS for local integration coverage, PASS for browser E2E coverage against the local or preview environment, and PASS for smoke coverage against the configured target environment.

**Step 5: Commit**

```bash
git add apps/gas tests docs
git commit -m "feat: add release verification and launch runbooks"
```

### Checkpoint E: Release readiness

Use this checkpoint after Task 10 and before any staging signoff or production launch.

**Automated verification**

- `pnpm --filter @sendly/shared vitest run packages/shared/tests/schema-version.test.ts`
- `pnpm --filter @sendly/shared vitest run packages/shared/tests/log-privacy.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/schema-migrations.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/referrer-import.test.ts`
- `pnpm --filter web vitest run apps/web/tests/request-guards.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/manual-attribution.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/status-transitions.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/status-event-audit.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/reporting-refresh.test.ts`
- `pnpm --filter gas vitest run apps/gas/tests/prospect-ops.test.ts`
- `pnpm vitest run tests/integration/submission-flow.test.ts`
- `pnpm vitest run tests/integration/setup-rerun-contracts.test.ts`
- `pnpm vitest run tests/integration/backup-restore-readiness.test.ts`
- `pnpm playwright test tests/e2e/referral-submission.spec.ts`
- `pnpm vitest run tests/smoke/post-deploy-smoke.test.ts`

**Manual verification**

- Run the full checklist in `docs/runbooks/manual-testing-checklist.md`.
- Verify custom domain routing and TLS on the target environment.
- Verify sender identity plus SPF, DKIM, and DMARC status for the live sending domain.
- Verify backup and restore runbooks are current and include the business-data workbook, admin workbook, and QR assets.
- Perform one non-production restore dry run or documented restore walkthrough before signoff.
- Confirm deployment and rollback steps are documented and current.
- Confirm business onboarding documentation covers referrer import validation and workbook migration expectations.
- Confirm suspicious-referral review controls are enabled and understood by the operator.
- Confirm `docs/runbooks/verification-matrix.md` maps every Phase 1 requirement to automated evidence or one explicitly justified manual release check.
- Confirm the current architecture still respects the extension rules at the top of this plan before accepting new requirements on top of it.

**Exit criteria**

- Do not call Phase 1 launch-ready until the internal slice, the intake slice, and the live infrastructure checks have all passed.
- Do not call Phase 1 launch-ready until backup coverage and restore readiness are proven by both automated checks and one live non-production walkthrough.
- Do not call Phase 1 launch-ready while any in-scope requirement lacks a mapped automated suite or one explicitly justified release-only manual check in `docs/runbooks/verification-matrix.md`.

**How to test**

Follow `docs/runbooks/testing-guide.md`, section `Checkpoint E`.

## Notes

- Keep all public writes append-only.
- Never couple API success to confirmation-email delivery, dashboard refresh, or leaderboard refresh.
- Treat Google Sheets as an event log, not a relational database.
- Keep all business secrets and workbook IDs out of public code and out of the business-data workbook.
- Do not build tenant registries, multi-client loaders, or per-client deployment layers in Phase 1.
- Use `@test-driven-development` discipline for each implementation task.
- After each task, run the listed tests before moving on.
- Gate merges on automated unit, integration, and E2E coverage.
- Use the manual checklist only for staging signoff, production launch, and infrastructure changes that are intentionally kept outside CI.
- Keep the rollout internal-first even though public intake remains part of Phase 1 later in the sequence.
