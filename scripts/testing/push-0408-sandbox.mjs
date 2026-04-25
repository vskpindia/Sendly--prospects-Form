import { mkdtempSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  buildSandboxStagingPlan,
  createSandboxClaspConfig,
  materializeSandboxStagingPlan,
  readLiveSandboxConfig
} from "./live-sandbox-config.mjs";

function resolveClaspEntryPoint() {
  try {
    const where = spawnSync("where", ["clasp"], { encoding: "utf8" });
    const cmdPath = (where.stdout ?? "")
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line.endsWith("clasp.cmd"));

    if (!cmdPath) return null;

    const content = readFileSync(cmdPath, "utf8");
    const match = content.match(/node_modules[\\/]@google[\\/]clasp[\\/][^\s"]+\.js/);
    if (!match) return null;

    return join(dirname(cmdPath), match[0]);
  } catch {
    return null;
  }
}

let _cachedClaspEntry;
function getClaspEntryPoint() {
  if (_cachedClaspEntry === undefined) {
    _cachedClaspEntry = resolveClaspEntryPoint();
  }
  return _cachedClaspEntry;
}

export function resolveClaspLaunch(platform = process.platform) {
  if (platform === "win32") {
    const entry = getClaspEntryPoint();
    if (entry) {
      return { command: process.execPath, args: [entry, "push", "--force"] };
    }
  }

  return { command: "npx", args: ["clasp", "push", "--force"] };
}

function parseArgs(argv) {
  const result = {};

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === "--config") {
      result.configPath = argv[++index];
      continue;
    }

    if (arg === "--workspace-root") {
      result.workspaceRoot = argv[++index];
      continue;
    }

    if (arg === "--staging-root") {
      result.stagingRoot = argv[++index];
      continue;
    }

    if (arg === "--dry-run") {
      result.dryRun = true;
      continue;
    }

    if (arg === "--help" || arg === "-h") {
      result.help = true;
      continue;
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  return result;
}

export function push0408Sandbox({
  workspaceRoot = process.cwd(),
  configPath,
  stagingRoot,
  env = process.env,
  dryRun = false,
  spawn = spawnSync,
  platform = process.platform
} = {}) {
  const resolvedConfigPath = configPath ?? "scripts/testing/live-sandbox.config.json";
  const config = readLiveSandboxConfig({
    cwd: workspaceRoot,
    configPath: resolvedConfigPath,
    sandboxScriptId: env.LIVE_SANDBOX_SCRIPT_ID ?? env.SANDBOX_SCRIPT_ID,
    workbookId: env.LIVE_SANDBOX_WORKBOOK_ID ?? env.SANDBOX_WORKBOOK_ID,
    driveFolderId: env.LIVE_SANDBOX_DRIVE_FOLDER_ID ?? env.SANDBOX_DRIVE_FOLDER_ID,
    adminEmail: env.LIVE_SANDBOX_ADMIN_EMAIL ?? env.SANDBOX_ADMIN_EMAIL
  });
  const resolvedStagingRoot = stagingRoot ?? mkdtempSync(join(tmpdir(), "sendly-0408-sandbox-"));
  const stagingPlan = buildSandboxStagingPlan({
    workspaceRoot,
    stagingRoot: resolvedStagingRoot,
    sandboxScriptId: config.sandboxScriptId
  });
  const claspConfig = createSandboxClaspConfig(config);

  if (dryRun) {
    return {
      config,
      stagingPlan: {
        ...stagingPlan,
        claspConfig
      },
      pushResult: null
    };
  }

  const materializedPlan = materializeSandboxStagingPlan(stagingPlan, { claspConfig });
  const claspLaunch = resolveClaspLaunch(platform);
  const pushResult = spawn(claspLaunch.command, claspLaunch.args, {
    cwd: materializedPlan.stagingSourceRoot,
    stdio: "inherit"
  });

  if (pushResult.error) {
    throw pushResult.error;
  }

  if (typeof pushResult.status === "number" && pushResult.status !== 0) {
    throw new Error(`clasp push failed with exit code ${pushResult.status}`);
  }

  return {
    config,
    stagingPlan: materializedPlan,
    pushResult
  };
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);

  if (options.help) {
    process.stdout.write(
      [
        "Usage: node scripts/testing/push-0408-sandbox.mjs [--config path] [--workspace-root path] [--staging-root path] [--dry-run]",
        "",
        "The config must provide sandboxScriptId and workbookId. Optional driveFolderId and adminEmail are preserved.",
        ""
      ].join("\n")
    );
    return;
  }

  const report = push0408Sandbox(options);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

const directExecutionUrl = process.argv[1] ? resolve(process.argv[1]) : null;
if (directExecutionUrl && import.meta.url === pathToFileURL(directExecutionUrl).href) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
