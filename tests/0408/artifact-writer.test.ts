import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { writeScenarioArtifacts } from "../../scripts/testing/write-scenario-artifacts.mjs";

describe("writeScenarioArtifacts", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("writes before, after, diff, and events json files for a scenario", async () => {
    const root = mkdtempSync(join(tmpdir(), "sendly-artifacts-"));
    const paths = await writeScenarioArtifacts({
      root,
      scenarioName: "submission.valid-clean",
      report: {
        clientContext: { clientId: "client-0408" },
        fixture: { seed: "base-client" },
        result: "SUB-00000001",
        error: null,
        before: { sheets: { Prospects: { headers: ["Submission ID"], rows: [], values: [] } } },
        after: { sheets: { Prospects: { headers: ["Submission ID"], rows: [], values: [] } } },
        diff: { master: {} },
        events: [{ source: "SpreadsheetApp", action: "appendRow", at: "" }]
      }
    });

    expect(paths).toEqual({
      before: join(root, "artifacts", "0408", "submission.valid-clean", "before.json"),
      after: join(root, "artifacts", "0408", "submission.valid-clean", "after.json"),
      diff: join(root, "artifacts", "0408", "submission.valid-clean", "diff.json"),
      events: join(root, "artifacts", "0408", "submission.valid-clean", "events.json"),
      report: join(root, "artifacts", "0408", "submission.valid-clean", "report.json")
    });

    expect(JSON.parse(readFileSync(paths.before, "utf8"))).toEqual({
      sheets: { Prospects: { headers: ["Submission ID"], rows: [], values: [] } }
    });
    expect(JSON.parse(readFileSync(paths.after, "utf8"))).toEqual({
      sheets: { Prospects: { headers: ["Submission ID"], rows: [], values: [] } }
    });
    expect(JSON.parse(readFileSync(paths.diff, "utf8"))).toEqual({ master: {} });
    expect(JSON.parse(readFileSync(paths.events, "utf8"))).toEqual([
      { source: "SpreadsheetApp", action: "appendRow", at: "" }
    ]);
    expect(JSON.parse(readFileSync(paths.report, "utf8"))).toMatchObject({
      clientContext: { clientId: "client-0408" },
      fixture: { seed: "base-client" },
      result: "SUB-00000001",
      error: null
    });
  });

  it("uses the current working directory when root is omitted", async () => {
    const root = mkdtempSync(join(tmpdir(), "sendly-artifacts-default-root-"));
    vi.spyOn(process, "cwd").mockReturnValue(root);

    const paths = await writeScenarioArtifacts({
      scenarioName: "admin.unauthorized-menu",
      report: {
        before: { sheets: {} },
        after: { sheets: {} },
        diff: {},
        events: []
      }
    });

    expect(paths.before).toBe(
      join(root, "artifacts", "0408", "admin.unauthorized-menu", "before.json")
    );
    expect(JSON.parse(readFileSync(paths.before, "utf8"))).toEqual({ sheets: {} });
  });

  it("rejects unsafe scenario names", async () => {
    await expect(() =>
      writeScenarioArtifacts({
        root: mkdtempSync(join(tmpdir(), "sendly-artifacts-unsafe-")),
        scenarioName: "..\\..\\outside",
        report: {
          before: { sheets: {} },
          after: { sheets: {} },
          diff: {},
          events: []
        }
      })
    ).toThrow(/safe artifact path segment/i);

    await expect(() =>
      writeScenarioArtifacts({
        root: mkdtempSync(join(tmpdir(), "sendly-artifacts-dot-")),
        scenarioName: ".",
        report: {
          before: { sheets: {} },
          after: { sheets: {} },
          diff: {},
          events: []
        }
      })
    ).toThrow(/safe artifact path segment/i);
  });

  it("requires all report sections to be present", async () => {
    await expect(() =>
      writeScenarioArtifacts({
        root: mkdtempSync(join(tmpdir(), "sendly-artifacts-missing-report-")),
        scenarioName: "submission.valid-clean",
        report: {
          after: { sheets: {} },
          diff: {},
          events: []
        }
      })
    ).toThrow(/report\.before is required/i);
  });

  it("rejects non-serializable report sections", async () => {
    await expect(() =>
      writeScenarioArtifacts({
        root: mkdtempSync(join(tmpdir(), "sendly-artifacts-non-serializable-")),
        scenarioName: "submission.valid-clean",
        report: {
          before: () => "nope",
          after: { sheets: {} },
          diff: {},
          events: []
        }
      })
    ).toThrow(/cannot serialize json payload/i);
  });

  it("keeps generated artifacts ignored except for the placeholder", () => {
    const gitignore = readFileSync(".gitignore", "utf8");

    expect(gitignore).toContain("artifacts/0408/*");
    expect(gitignore).toContain("!artifacts/0408/.gitkeep");
  });
});
