import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  buildSandboxStagingPlan,
  createSandboxClaspConfig,
  materializeSandboxStagingPlan,
  readLiveSandboxConfig
} from "../../scripts/testing/live-sandbox-config.mjs";
import {
  push0408Sandbox,
  resolveClaspLaunch
} from "../../scripts/testing/push-0408-sandbox.mjs";

function toPosixPath(value: string) {
  return value.replace(/\\/g, "/");
}

function createSandboxWorkspaceFixture() {
  const workspaceRoot = mkdtempSync(join(tmpdir(), "sendly-live-sandbox-workspace-"));
  const sourceRoot = join(workspaceRoot, "0408");

  mkdirSync(sourceRoot, { recursive: true });
  writeFileSync(join(sourceRoot, "appsscript.json"), "{\n  \"timeZone\": \"UTC\"\n}\n", "utf8");
  writeFileSync(join(sourceRoot, "Main.js"), "function run() {}\n", "utf8");
  writeFileSync(join(sourceRoot, ".clasp.json"), "{\n  \"scriptId\": \"live\"\n}\n", "utf8");

  return { workspaceRoot, sourceRoot };
}

describe("live sandbox config helpers", () => {
  it("requires sandbox script id and workbook id", () => {
    expect(() => readLiveSandboxConfig({})).toThrow(/sandbox script id/i);
    expect(() => readLiveSandboxConfig({ sandboxScriptId: "sandbox-script" })).toThrow(
      /workbook id/i
    );
  });

  it("loads config from a file and lets env override it", () => {
    const cwd = mkdtempSync(join(tmpdir(), "sendly-live-sandbox-config-"));
    const configPath = join(cwd, "sandbox.json");
    writeFileSync(
      configPath,
      JSON.stringify(
        {
          sandboxScriptId: "file-script-id",
          workbookId: "file-workbook-id",
          driveFolderId: "file-drive-folder-id",
          adminEmail: "file-admin@example.com"
        },
        null,
        2
      ),
      "utf8"
    );

    const config = readLiveSandboxConfig({
      cwd,
      configPath: "sandbox.json",
      env: {
        LIVE_SANDBOX_WORKBOOK_ID: "env-workbook-id",
        LIVE_SANDBOX_ADMIN_EMAIL: "env-admin@example.com"
      }
    });

    expect(config).toEqual({
      sandboxScriptId: "file-script-id",
      workbookId: "env-workbook-id",
      driveFolderId: "file-drive-folder-id",
      adminEmail: "env-admin@example.com"
    });
  });

  it("normalizes the optional sandbox config fields", () => {
    const config = readLiveSandboxConfig({
      sandboxScriptId: "sandbox-script-id",
      workbookId: "sandbox-workbook-id",
      driveFolderId: "sandbox-folder-id",
      adminEmail: "admin@example.com"
    });

    expect(config).toEqual({
      sandboxScriptId: "sandbox-script-id",
      workbookId: "sandbox-workbook-id",
      driveFolderId: "sandbox-folder-id",
      adminEmail: "admin@example.com"
    });

    expect(createSandboxClaspConfig(config)).toEqual({
      scriptId: "sandbox-script-id",
      rootDir: ""
    });
  });

  it("builds a staging plan that writes a generated clasp config outside the source tree", () => {
    const { workspaceRoot } = createSandboxWorkspaceFixture();
    const plan = buildSandboxStagingPlan({
      workspaceRoot,
      stagingRoot: mkdtempSync(join(tmpdir(), "sendly-live-sandbox-stage-")),
      sandboxScriptId: "sandbox-script-id"
    });

    expect(toPosixPath(plan.sourceRoot)).toMatch(/\/0408$/);
    expect(toPosixPath(plan.generatedClaspConfigPath)).toMatch(/\/0408\/\.clasp\.json$/);
    expect(toPosixPath(plan.checkedInClaspConfigPath)).toMatch(/\/0408\/\.clasp\.json$/);
    expect(plan.filesToCopy).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sourcePath: expect.any(String),
          targetPath: expect.any(String)
        })
      ])
    );
    expect(
      plan.filesToCopy.map((entry) => ({
        sourcePath: toPosixPath(entry.sourcePath),
        targetPath: toPosixPath(entry.targetPath)
      }))
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sourcePath: expect.stringMatching(/\/0408\/appsscript\.json$/),
          targetPath: expect.stringMatching(/\/0408\/appsscript\.json$/)
        })
      ])
    );
    expect(
      plan.filesToCopy
        .map((entry) => toPosixPath(entry.sourcePath))
        .some((sourcePath) => /\/0408\/\.clasp\.json$/.test(sourcePath))
    ).toBe(false);
  });

  it("rejects staging roots that collapse onto the checked-in 0408 tree", () => {
    const { workspaceRoot } = createSandboxWorkspaceFixture();

    expect(() =>
      buildSandboxStagingPlan({
        workspaceRoot,
        stagingRoot: workspaceRoot,
        sandboxScriptId: "sandbox-script-id"
      })
    ).toThrow(/outside the 0408 source tree/i);
  });

  it("fails fast when the workspace is missing the 0408 source bundle", () => {
    const workspaceRoot = mkdtempSync(join(tmpdir(), "sendly-missing-0408-workspace-"));
    const stagingRoot = mkdtempSync(join(tmpdir(), "sendly-missing-0408-stage-"));

    expect(() =>
      buildSandboxStagingPlan({
        workspaceRoot,
        stagingRoot,
        sandboxScriptId: "sandbox-script-id"
      })
    ).toThrow(/0408 source directory not found/i);
  });

  it("fails fast when appsscript.json is missing from the staged source bundle", () => {
    const workspaceRoot = mkdtempSync(join(tmpdir(), "sendly-missing-manifest-workspace-"));
    const sourceRoot = join(workspaceRoot, "0408");
    const stagingRoot = mkdtempSync(join(tmpdir(), "sendly-missing-manifest-stage-"));

    mkdirSync(sourceRoot, { recursive: true });
    writeFileSync(join(sourceRoot, "Main.js"), "function run() {}\n", "utf8");

    expect(() =>
      buildSandboxStagingPlan({
        workspaceRoot,
        stagingRoot,
        sandboxScriptId: "sandbox-script-id"
      })
    ).toThrow(/appsscript\.json/i);
  });

  it("clears stale staged files before copying the current source bundle", () => {
    const { workspaceRoot } = createSandboxWorkspaceFixture();
    const stagingRoot = mkdtempSync(join(tmpdir(), "sendly-stale-stage-"));
    const staleFilePath = join(stagingRoot, "0408", "obsolete.js");

    mkdirSync(join(stagingRoot, "0408"), { recursive: true });
    writeFileSync(staleFilePath, "obsolete\n", "utf8");

    const plan = buildSandboxStagingPlan({
      workspaceRoot,
      stagingRoot,
      sandboxScriptId: "sandbox-script-id"
    });

    materializeSandboxStagingPlan(plan);

    expect(existsSync(staleFilePath)).toBe(false);
    expect(existsSync(join(stagingRoot, "0408", "Main.js"))).toBe(true);
  });

  it("writes a staged manifest with executionApi access for clasp run-function", () => {
    const { workspaceRoot, sourceRoot } = createSandboxWorkspaceFixture();
    const stagingRoot = mkdtempSync(join(tmpdir(), "sendly-execution-api-stage-"));
    const sourceManifestPath = join(sourceRoot, "appsscript.json");
    const sourceManifest = readFileSync(sourceManifestPath, "utf8");

    const plan = buildSandboxStagingPlan({
      workspaceRoot,
      stagingRoot,
      sandboxScriptId: "sandbox-script-id"
    });

    materializeSandboxStagingPlan(plan);

    const stagedManifest = JSON.parse(readFileSync(join(stagingRoot, "0408", "appsscript.json"), "utf8"));

    expect(stagedManifest).toEqual(
      expect.objectContaining({
        timeZone: "UTC",
        executionApi: expect.objectContaining({
          access: "ANYONE"
        })
      })
    );
    expect(readFileSync(sourceManifestPath, "utf8")).toBe(sourceManifest);
  });

  it("rejects malformed plans before removing any staged files", () => {
    const { workspaceRoot } = createSandboxWorkspaceFixture();
    const plan = buildSandboxStagingPlan({
      workspaceRoot,
      stagingRoot: mkdtempSync(join(tmpdir(), "sendly-invalid-plan-stage-")),
      sandboxScriptId: "sandbox-script-id"
    });

    expect(Object.isFrozen(plan)).toBe(true);
    expect(Object.isFrozen(plan.filesToCopy)).toBe(true);
    expect(Object.isFrozen(plan.filesToCopy[0])).toBe(true);
    expect(() => {
      plan.stagingSourceRoot = plan.sourceRoot;
    }).toThrow();
    expect(() => {
      plan.filesToCopy = [];
    }).toThrow();

    expect(() => materializeSandboxStagingPlan({} as never)).toThrow(
      /buildSandboxStagingPlan/i
    );
  });

  it("prevents post-build tampering of staged output paths", () => {
    const { workspaceRoot } = createSandboxWorkspaceFixture();
    const plan = buildSandboxStagingPlan({
      workspaceRoot,
      stagingRoot: mkdtempSync(join(tmpdir(), "sendly-path-escape-stage-")),
      sandboxScriptId: "sandbox-script-id"
    });

    expect(() => {
      plan.generatedClaspConfigPath = join(plan.sourceRoot, ".clasp.json");
    }).toThrow();
    expect(() => {
      plan.filesToCopy[0].targetPath = join(plan.sourceRoot, "Main.js");
    }).toThrow();
    expect(() => {
      plan.filesToCopy[0].sourcePath = join(plan.workspaceRoot, "outside.js");
    }).toThrow();
  });

  it("launches clasp through npx and keeps the local live config file ignored", () => {
    const { workspaceRoot } = createSandboxWorkspaceFixture();
    const stagingRoot = mkdtempSync(join(tmpdir(), "sendly-push-stage-"));
    const spawn = vi.fn(() => ({ status: 0 }));
    const gitignore = readFileSync(".gitignore", "utf8");

    const result = push0408Sandbox({
      workspaceRoot,
      stagingRoot,
      env: {
        LIVE_SANDBOX_SCRIPT_ID: "sandbox-script-id",
        LIVE_SANDBOX_WORKBOOK_ID: "sandbox-workbook-id"
      },
      dryRun: false,
      spawn,
      platform: "win32"
    });

    const launch = resolveClaspLaunch("win32");
    expect(launch.args).toEqual(
      expect.arrayContaining(["push", "--force"])
    );
    expect(spawn).toHaveBeenCalledWith(
      launch.command,
      launch.args,
      expect.objectContaining({
        cwd: result.stagingPlan.stagingSourceRoot,
        stdio: "inherit"
      })
    );
    expect(gitignore).toContain("scripts/testing/live-sandbox.config.json");
  });

  it("keeps dry-run non-destructive for an existing staging directory", () => {
    const { workspaceRoot } = createSandboxWorkspaceFixture();
    const stagingRoot = mkdtempSync(join(tmpdir(), "sendly-dry-run-stage-"));
    const staleFilePath = join(stagingRoot, "0408", "obsolete.js");

    mkdirSync(join(stagingRoot, "0408"), { recursive: true });
    writeFileSync(staleFilePath, "obsolete\n", "utf8");

    const result = push0408Sandbox({
      workspaceRoot,
      stagingRoot,
      env: {
        LIVE_SANDBOX_SCRIPT_ID: "sandbox-script-id",
        LIVE_SANDBOX_WORKBOOK_ID: "sandbox-workbook-id"
      },
      dryRun: true
    });

    expect(existsSync(staleFilePath)).toBe(true);
    expect(existsSync(join(stagingRoot, "0408", ".clasp.json"))).toBe(false);
    expect(result.pushResult).toBeNull();
    expect(result.stagingPlan.claspConfig).toEqual({
      scriptId: "sandbox-script-id",
      rootDir: ""
    });
  });
});
