import { describe, expect, it } from "vitest";
import {
  isRoot0408RequestArg,
  isRootWorkspaceRequestArg,
  normalizeRootWorkspaceFilter,
  resolveExactRootWorkspaceSubtrees,
  resolveRoot0408Filters,
  resolveVitestExecutionPlan
} from "../../scripts/run-vitest-flow.mjs";

describe("resolveVitestExecutionPlan", () => {
  it("stops after the workspace-root branch and does not schedule package-local vitest", () => {
    const plan = resolveVitestExecutionPlan({
      packageRoot: "F:/Sendly",
      args: ["run", "tests/0408", "--coverage"]
    });

    expect(plan).toMatchObject({
      isWorkspaceRoot: true,
      coverageRequested: true,
      runRootWorkspaceTests: true,
      stageScriptsTree: true,
      stageWorkspaceSources: false,
      runPackageLocalTests: false,
      packageArgsByTarget: []
    });
  });

  it("stages workspace sources for exact root tests outside 0408", () => {
    const plan = resolveVitestExecutionPlan({
      packageRoot: "F:/Sendly",
      args: ["run", "tests/integration/preintegration-submission-flow.test.ts", "--coverage"]
    });

    expect(plan).toMatchObject({
      isWorkspaceRoot: true,
      coverageRequested: true,
      stageWorkspaceSources: true,
      packageArgsByTarget: []
    });
  });

  it("expands the 0408 directory into explicit transpiled test files", () => {
    const filters = resolveRoot0408Filters({
      args: ["run", "tests/0408", "--coverage"],
      root0408TestFiles: [
        "tests/0408/artifact-writer.test.js",
        "tests/0408/run-vitest-flow.test.js",
        "tests/0408/live-runner.test.js"
      ]
    });

    expect(filters).toEqual([
      "tests/0408/artifact-writer.test.js",
      "tests/0408/run-vitest-flow.test.js",
      "tests/0408/live-runner.test.js"
    ]);
  });

  it("expands 0408 glob requests into explicit transpiled test files", () => {
    const filters = resolveRoot0408Filters({
      args: ["run", "tests/0408/**/*.test.ts"],
      root0408TestFiles: [
        "tests/0408/artifact-writer.test.js",
        "tests/0408/run-vitest-flow.test.js",
        "tests/0408/live-runner.test.js"
      ]
    });

    expect(filters).toEqual([
      "tests/0408/artifact-writer.test.js",
      "tests/0408/run-vitest-flow.test.js",
      "tests/0408/live-runner.test.js"
    ]);
  });

  it("preserves exact 0408 file invocation as a single transpiled file", () => {
    const filters = resolveRoot0408Filters({
      args: ["run", "tests/0408/run-vitest-flow.test.ts"],
      root0408TestFiles: [
        "tests/0408/artifact-writer.test.js",
        "tests/0408/run-vitest-flow.test.js",
        "tests/0408/live-runner.test.js"
      ]
    });

    expect(filters).toEqual(["tests/0408/run-vitest-flow.test.js"]);
  });

  it("treats the 0408 directory and scoped globs as workspace-root requests", () => {
    expect(isRoot0408RequestArg("tests/0408")).toBe(true);
    expect(isRoot0408RequestArg("tests/0408/**/*.test.ts")).toBe(true);
    expect(isRoot0408RequestArg("tests/0408/run-vitest-flow.test.ts")).toBe(true);
    expect(isRoot0408RequestArg("tests/integration/submission.test.ts")).toBe(false);
  });

  it("treats any root tests path as a workspace request and normalizes exact ts files", () => {
    expect(isRootWorkspaceRequestArg("tests/integration/preintegration-submission-flow.test.ts")).toBe(
      true
    );
    expect(isRootWorkspaceRequestArg("packages/shared/src/index.ts")).toBe(false);
    expect(normalizeRootWorkspaceFilter("tests/integration/preintegration-submission-flow.test.ts")).toBe(
      "tests/integration/preintegration-submission-flow.test.js"
    );
  });

  it("resolves unique exact root subtrees across multiple directories", () => {
    const subtrees = resolveExactRootWorkspaceSubtrees({
      args: [
        "run",
        "tests/integration/preintegration-submission-flow.test.ts",
        "tests/admin/menu-action.test.ts",
        "--coverage"
      ]
    });

    expect(subtrees).toEqual(["tests/integration", "tests/admin"]);
    expect(
      normalizeRootWorkspaceFilter("tests/integration/preintegration-submission-flow.test.ts")
    ).toBe("tests/integration/preintegration-submission-flow.test.js");
    expect(normalizeRootWorkspaceFilter("tests/admin/menu-action.test.ts")).toBe(
      "tests/admin/menu-action.test.js"
    );
  });
});
