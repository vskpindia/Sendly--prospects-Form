import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";

const SOURCE_DIR_NAME = "0408";
const trustedSandboxPlans = new WeakSet();

function normalizeOptionalString(value, fieldName) {
  if (typeof value === "undefined" || value === null) {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new Error(`${fieldName} must be a string`);
  }

  const normalized = value.trim();
  return normalized.length > 0 ? normalized : undefined;
}

function readJsonObjectIfPresent(filePath) {
  if (!filePath || !existsSync(filePath)) {
    return {};
  }

  const raw = readFileSync(filePath, "utf8");
  const parsed = JSON.parse(raw);

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`Expected ${filePath} to contain a JSON object`);
  }

  return parsed;
}

function enableExecutionApi(manifest) {
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    throw new Error("Expected staged appsscript.json to contain a JSON object");
  }

  const currentExecutionApi = manifest.executionApi;
  const normalizedExecutionApi =
    currentExecutionApi && typeof currentExecutionApi === "object" && !Array.isArray(currentExecutionApi)
      ? {
          ...currentExecutionApi,
          access: "ANYONE"
        }
      : {
          access: "ANYONE"
        };

  const sandboxScopes = [
    "https://www.googleapis.com/auth/spreadsheets",
    "https://www.googleapis.com/auth/drive",
    "https://www.googleapis.com/auth/gmail.send",
    "https://www.googleapis.com/auth/script.external_request",
    "https://www.googleapis.com/auth/script.scriptapp"
  ];

  return {
    ...manifest,
    executionApi: normalizedExecutionApi,
    oauthScopes: sandboxScopes
  };
}

function coerceConfigShape(source = {}) {
  const coerced = {};
  const sandboxScriptId =
    normalizeOptionalString(source.sandboxScriptId, "sandboxScriptId") ??
    normalizeOptionalString(source.scriptId, "scriptId");
  const workbookId = normalizeOptionalString(source.workbookId, "workbookId");
  const driveFolderId = normalizeOptionalString(source.driveFolderId, "driveFolderId");
  const adminEmail = normalizeOptionalString(source.adminEmail, "adminEmail");

  if (sandboxScriptId) {
    coerced.sandboxScriptId = sandboxScriptId;
  }

  if (workbookId) {
    coerced.workbookId = workbookId;
  }

  if (driveFolderId) {
    coerced.driveFolderId = driveFolderId;
  }

  if (adminEmail) {
    coerced.adminEmail = adminEmail;
  }

  return coerced;
}

function assertRequiredSandboxConfig(config) {
  if (!config.sandboxScriptId) {
    throw new Error("sandbox script id is required");
  }

  if (!config.workbookId) {
    throw new Error("sandbox workbook id is required");
  }
}

export function readLiveSandboxConfig({
  configPath,
  cwd = process.cwd(),
  env = process.env,
  ...overrides
} = {}) {
  const resolvedConfigPath = configPath ? resolve(cwd, configPath) : undefined;
  const fileConfig = coerceConfigShape(readJsonObjectIfPresent(resolvedConfigPath));
  const envConfig = coerceConfigShape({
    sandboxScriptId: normalizeOptionalString(
      env.LIVE_SANDBOX_SCRIPT_ID ?? env.SANDBOX_SCRIPT_ID,
      "sandboxScriptId"
    ),
    workbookId: normalizeOptionalString(
      env.LIVE_SANDBOX_WORKBOOK_ID ?? env.SANDBOX_WORKBOOK_ID,
      "workbookId"
    ),
    driveFolderId: normalizeOptionalString(
      env.LIVE_SANDBOX_DRIVE_FOLDER_ID ?? env.SANDBOX_DRIVE_FOLDER_ID,
      "driveFolderId"
    ),
    adminEmail: normalizeOptionalString(
      env.LIVE_SANDBOX_ADMIN_EMAIL ?? env.SANDBOX_ADMIN_EMAIL,
      "adminEmail"
    )
  });
  const overrideConfig = coerceConfigShape(overrides);

  const config = {
    ...fileConfig,
    ...envConfig,
    ...overrideConfig
  };

  assertRequiredSandboxConfig(config);

  const normalized = {
    sandboxScriptId: config.sandboxScriptId,
    workbookId: config.workbookId
  };

  if (config.driveFolderId) {
    normalized.driveFolderId = config.driveFolderId;
  }

  if (config.adminEmail) {
    normalized.adminEmail = config.adminEmail;
  }

  return normalized;
}

export function createSandboxClaspConfig({ sandboxScriptId, rootDir = "" } = {}) {
  const normalizedScriptId = normalizeOptionalString(sandboxScriptId, "sandboxScriptId");

  if (!normalizedScriptId) {
    throw new Error("sandbox script id is required");
  }

  const normalizedRootDir = normalizeOptionalString(rootDir, "rootDir") ?? "";

  return {
    scriptId: normalizedScriptId,
    rootDir: normalizedRootDir
  };
}

function isCopyableSourceFile(filePath) {
  if (basename(filePath) === ".clasp.json") {
    return false;
  }

  return /\.(js|gs|html|json)$/i.test(filePath);
}

function collectCopyableFiles(sourceRoot) {
  const discovered = [];

  walk(sourceRoot);
  return discovered.sort((left, right) => left.localeCompare(right));

  function walk(currentRoot) {
    let entries;
    try {
      entries = readdirSync(currentRoot, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const fullPath = join(currentRoot, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
        continue;
      }

      if (!entry.isFile() || !isCopyableSourceFile(fullPath)) {
        continue;
      }

      discovered.push(fullPath);
    }
  }
}

function isPathWithinRoot(rootPath, candidatePath) {
  if (typeof candidatePath !== "string") {
    return false;
  }

  const relativePath = relative(rootPath, candidatePath);
  return (
    candidatePath === rootPath ||
    (relativePath.length > 0 &&
      !relativePath.startsWith("..") &&
      !isAbsolute(relativePath))
  );
}

function freezeSandboxStagingPlan(plan) {
  for (const file of plan.filesToCopy) {
    Object.freeze(file);
  }

  Object.freeze(plan.filesToCopy);
  return Object.freeze(plan);
}

export function buildSandboxStagingPlan({
  workspaceRoot = process.cwd(),
  stagingRoot,
  sandboxScriptId,
  sourceDirName = SOURCE_DIR_NAME
} = {}) {
  const normalizedWorkspaceRoot = resolve(workspaceRoot);
  if (typeof stagingRoot !== "string" || stagingRoot.trim().length === 0) {
    throw new Error("stagingRoot is required");
  }

  const normalizedStagingRoot = resolve(stagingRoot);
  const sourceRoot = resolve(normalizedWorkspaceRoot, sourceDirName);
  const stagingSourceRoot = join(normalizedStagingRoot, sourceDirName);
  const manifestPath = join(sourceRoot, "appsscript.json");
  const checkedInClaspConfigPath = join(sourceRoot, ".clasp.json");
  const generatedClaspConfigPath = join(stagingSourceRoot, ".clasp.json");

  if (!existsSync(sourceRoot)) {
    throw new Error(`0408 source directory not found at ${sourceRoot}`);
  }

  if (!existsSync(manifestPath)) {
    throw new Error(`Expected appsscript.json at ${manifestPath}`);
  }

  const stagingRelativeToSource = relative(sourceRoot, stagingSourceRoot);
  if (
    stagingSourceRoot === sourceRoot ||
    (stagingRelativeToSource &&
      !stagingRelativeToSource.startsWith("..") &&
      !isAbsolute(stagingRelativeToSource))
  ) {
    throw new Error("stagingRoot must be outside the 0408 source tree");
  }

  const filesToCopy = collectCopyableFiles(sourceRoot).map((sourcePath) => ({
    sourcePath,
    targetPath: join(stagingSourceRoot, relative(sourceRoot, sourcePath))
  }));

  if (filesToCopy.length === 0) {
    throw new Error(`No copyable 0408 source files found at ${sourceRoot}`);
  }

  const plan = {
    workspaceRoot: normalizedWorkspaceRoot,
    sourceRoot,
    stagingRoot: normalizedStagingRoot,
    stagingSourceRoot,
    sourceDirName,
    sandboxScriptId: normalizeOptionalString(sandboxScriptId, "sandboxScriptId"),
    checkedInClaspConfigPath,
    generatedClaspConfigPath,
    filesToCopy
  };

  const frozenPlan = freezeSandboxStagingPlan(plan);
  trustedSandboxPlans.add(frozenPlan);
  return frozenPlan;
}

export function materializeSandboxStagingPlan(plan, { claspConfig } = {}) {
  if (!plan || typeof plan !== "object") {
    throw new Error("plan is required");
  }

  if (!trustedSandboxPlans.has(plan)) {
    throw new Error("plan must come from buildSandboxStagingPlan");
  }

  if (
    typeof plan.sourceRoot !== "string" ||
    typeof plan.stagingSourceRoot !== "string" ||
    typeof plan.generatedClaspConfigPath !== "string"
  ) {
    throw new Error("plan is missing required sandbox staging paths");
  }

  const stagingRelativeToSource = relative(plan.sourceRoot, plan.stagingSourceRoot);
  if (
    plan.stagingSourceRoot === plan.sourceRoot ||
    (stagingRelativeToSource &&
      !stagingRelativeToSource.startsWith("..") &&
      !isAbsolute(stagingRelativeToSource))
  ) {
    throw new Error("stagingRoot must be outside the 0408 source tree");
  }

  if (!isPathWithinRoot(plan.stagingSourceRoot, plan.generatedClaspConfigPath)) {
    throw new Error("generatedClaspConfigPath must stay within stagingSourceRoot");
  }

  if (!Array.isArray(plan.filesToCopy) || plan.filesToCopy.length === 0) {
    throw new Error("filesToCopy must include at least one staged source file");
  }

  for (const file of plan.filesToCopy ?? []) {
    if (
      !file ||
      typeof file.sourcePath !== "string" ||
      typeof file.targetPath !== "string"
    ) {
      throw new Error("filesToCopy entries must define sourcePath and targetPath");
    }

    if (!isPathWithinRoot(plan.sourceRoot, file.sourcePath)) {
      throw new Error("filesToCopy sourcePath must stay within sourceRoot");
    }

    if (!isPathWithinRoot(plan.stagingSourceRoot, file.targetPath)) {
      throw new Error("filesToCopy targetPath must stay within stagingSourceRoot");
    }
  }

  const resolvedConfig = claspConfig ?? createSandboxClaspConfig(plan);

  rmSync(plan.stagingSourceRoot, { recursive: true, force: true });
  mkdirSync(plan.stagingSourceRoot, { recursive: true });

  for (const file of plan.filesToCopy ?? []) {
    mkdirSync(dirname(file.targetPath), { recursive: true });
    copyFileSync(file.sourcePath, file.targetPath);
  }

  const stagedManifestPath = join(plan.stagingSourceRoot, "appsscript.json");
  const stagedManifest = readJsonObjectIfPresent(stagedManifestPath);

  writeFileSync(
    stagedManifestPath,
    `${JSON.stringify(enableExecutionApi(stagedManifest), null, 2)}\n`,
    "utf8"
  );

  mkdirSync(dirname(plan.generatedClaspConfigPath), { recursive: true });
  writeFileSync(
    plan.generatedClaspConfigPath,
    `${JSON.stringify(resolvedConfig, null, 2)}\n`,
    "utf8"
  );

  return {
    ...plan,
    claspConfig: resolvedConfig
  };
}
