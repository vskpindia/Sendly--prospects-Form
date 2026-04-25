import { existsSync, mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runHarnessScenario } from "./helpers/run-scenario";
import { findScenario } from "./scenarios/types";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("runHarnessScenario", () => {
  it("returns result, events, and workbook diffs for a named scenario", async () => {
    const report = await runHarnessScenario(findScenario("submission.valid-clean"));

    expect(report.result).toBe("SUB-00000001");
    expect(report.error).toBeUndefined();
    expect(report.before).toBeDefined();
    expect(report.after).toBeDefined();
    expect(report.diff).toBeDefined();
    expect(report.events.length).toBeGreaterThan(0);
  });

  it("captures expected errors without losing workbook state", async () => {
    const report = await runHarnessScenario(findScenario("submission.invalid-token"));

    expect(report.result).toBeUndefined();
    expect(String(report.error)).toContain("Invalid referral token");
    expect(report.before).toBeDefined();
    expect(report.after).toBeDefined();
    expect(report.diff).toBeDefined();
    expect(report.events.length).toBeGreaterThan(0);
  });

  it("discovers scenario runtime sources recursively instead of relying on a fixed list", async () => {
    const tempWorkspace = mkdtempSync(join(tmpdir(), "sendly-0408-discovery-"));
    const scenarioRoot = join(tempWorkspace, "tests/0408");
    mkdirSync(join(scenarioRoot, "helpers/nested"), { recursive: true });
    mkdirSync(join(scenarioRoot, "scenarios"), { recursive: true });
    writeFileSync(join(scenarioRoot, "helpers/nested/extra.ts"), "export const extra = 1;\n", "utf8");
    writeFileSync(join(scenarioRoot, "scenarios/sample.ts"), "export const sample = 1;\n", "utf8");
    writeFileSync(
      join(scenarioRoot, "scenarios/sample.test.ts"),
      "export const ignored = 1;\n",
      "utf8"
    );

    const runnerModule = await import(
      pathToFileURL(resolve("scripts/testing/run-harness-scenario.mjs")).href
    );
    const sources = runnerModule.collectScenarioSourceFiles(tempWorkspace);

    expect(sources).toContain("tests/0408/helpers/nested/extra.ts");
    expect(sources).toContain("tests/0408/scenarios/sample.ts");
    expect(sources).not.toContain("tests/0408/scenarios/sample.test.ts");
  });

  it("writes harness artifacts for a named scenario when invoked through the CLI entrypoint", async () => {
    const { main: runHarnessScenarioMain } = await import(
      "../../scripts/testing/run-harness-scenario.mjs"
    );
    const artifactRoot = mkdtempSync(join(tmpdir(), "sendly-harness-artifacts-"));
    const writeSpy = vi.spyOn(process.stdout, "write").mockReturnValue(true);

    await runHarnessScenarioMain([
      "node",
      "scripts/testing/run-harness-scenario.mjs",
      "submission.valid-clean",
      "--artifact-root",
      artifactRoot,
      "--quiet"
    ]);

    expect(writeSpy).not.toHaveBeenCalled();

    const scenarioRoot = join(artifactRoot, "artifacts", "0408", "submission.valid-clean");
    expect(existsSync(join(scenarioRoot, "before.json"))).toBe(true);
    expect(existsSync(join(scenarioRoot, "after.json"))).toBe(true);
    expect(existsSync(join(scenarioRoot, "diff.json"))).toBe(true);
    expect(existsSync(join(scenarioRoot, "events.json"))).toBe(true);
    expect(existsSync(join(scenarioRoot, "report.json"))).toBe(true);
  });
});
