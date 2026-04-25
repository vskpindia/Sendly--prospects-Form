import { spawnSync } from "node:child_process";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, extname, join, relative } from "node:path";
import {
  isCoverageArg,
  isExactRootWorkspaceFileArg,
  isWorkspaceRoot,
  isRootWorkspaceRequestArg,
  isRoot0408RequestArg,
  normalizeRootWorkspaceFilter,
  resolveExactRootWorkspaceSubtrees,
  resolveRoot0408Filters,
  resolveVitestExecutionPlan
} from "./run-vitest-flow.mjs";

const packageRoot = process.cwd();
const workspaceRoot = isWorkspaceRoot(packageRoot)
  ? packageRoot
  : join(packageRoot, "..", "..");
const tempRoot = join(packageRoot, ".vitest-tmp");
const rootTempRoot = join(tempRoot, "__root__");
const sharedSourceRoot = join(workspaceRoot, "packages", "shared", "src");
const sharedTempRoot = join(rootTempRoot, "packages", "shared", "src");
const webSourceRoot = join(workspaceRoot, "apps", "web", "src");
const webTempRoot = join(rootTempRoot, "apps", "web", "src");
const webNodeModulesRoot = join(workspaceRoot, "apps", "web", "node_modules");
const scriptsSourceRoot = join(workspaceRoot, "scripts");
const scriptsTempRoot = join(rootTempRoot, "scripts");
const rootTestsRoot = join(workspaceRoot, "tests");
const root0408TestsRoot = join(workspaceRoot, "tests", "0408");
const root0408Root = join(workspaceRoot, "0408");
const args = process.argv.slice(2);
const executionPlan = resolveVitestExecutionPlan({ packageRoot, args });
let startVitestPromise;
let typeScriptPromise;

const baseCoverageConfig = {
  provider: "v8",
  enabled: true,
  reporter: ["text"],
  reportOnFailure: true
};

const scoped0408CoverageConfig = {
  ...baseCoverageConfig,
  all: true,
  include: ["0408/**/*.js"],
  exclude: [
    "0408/Code.js",
    "0408/TemplateService.js",
    "0408/TestSupport.js",
    "0408/SmsPlaceholderService.js",
    "0408/Sidebar.html",
    "0408/.clasp.json",
    "0408/appsscript.json"
  ]
};

if (executionPlan.isWorkspaceRoot) {
  await runWorkspaceTests({
    args,
    coverageRequested: executionPlan.coverageRequested,
    stageWorkspaceSources: executionPlan.stageWorkspaceSources,
    packageArgsByTarget: executionPlan.packageArgsByTarget,
    stageScriptsTree: executionPlan.stageScriptsTree
  });
  process.exitCode ??= 0;
} else {
  await runPackageLocalTests({
    coverageRequested: executionPlan.coverageRequested,
    filters: executionPlan.filteredArgs
  });
  process.exitCode ??= 0;
}

async function runPackageLocalTests({ coverageRequested, filters }) {
  const startVitest = await loadStartVitest();
  await rm(tempRoot, { recursive: true, force: true });
  await mkdir(tempRoot, { recursive: true });

  await transpileTree(packageRoot, tempRoot);
  if (packageRoot.endsWith("apps\\web") || packageRoot.endsWith("apps/web")) {
    await transpileTree(sharedSourceRoot, sharedTempRoot);
  }

  await startVitest(
    "test",
    filters.map((arg) =>
      arg
        .replace(/^apps\/web\//, "")
        .replace(/^packages\/shared\//, "")
        .replace(/\.tsx?$/, ".js")
    ),
    {
      root: tempRoot,
      run: true,
      environment: resolveDefaultEnvironment(packageRoot),
      ...(coverageRequested ? { coverage: baseCoverageConfig } : {}),
      environmentMatchGlobs:
        packageRoot.endsWith("Sendly") || packageRoot.endsWith("Sendly\\")
          ? [["apps/web/**/*.js", "jsdom"], ["packages/shared/**/*.js", "node"]]
          : undefined,
      pool: "threads",
      poolOptions: {
        threads: {
          singleThread: true,
          isolate: false
        },
        forks: {
          singleFork: true,
          isolate: false
        }
      }
    },
    {
      resolve: {
        alias:
          packageRoot.endsWith("apps\\web") || packageRoot.endsWith("apps/web")
            ? {
                "@sendly/shared": join(sharedTempRoot, "index.js")
              }
            : undefined,
        preserveSymlinks: true
      }
    }
  );
}

function resolveDefaultEnvironment(root) {
  if (root.endsWith("apps\\web") || root.endsWith("apps/web")) {
    return "jsdom";
  }

  return "node";
}

async function runWorkspaceTests({
  args: cliArgs,
  coverageRequested,
  stageWorkspaceSources,
  packageArgsByTarget,
  stageScriptsTree
}) {
  const filteredArgs = cliArgs.filter((arg) => arg !== "run" && !isCoverageArg(arg));
  const rootArgs = filteredArgs.filter(isRootWorkspaceRequestArg);
  const workspaceFilters = filteredArgs.map((arg) =>
    isRootWorkspaceRequestArg(arg) ? normalizeFilterPath(normalizeRootWorkspaceFilter(arg)) : arg
  );
  let failed = false;

  if (filteredArgs.length === 0 || rootArgs.length > 0) {
    if (filteredArgs.length === 0) {
      const rootWorkspaceTestFiles = await collectRootWorkspaceTestFiles(rootTestsRoot);

      for (const filter of rootWorkspaceTestFiles.map(normalizeFilterPath)) {
        const childArgs = ["./scripts/run-vitest.mjs", "run", filter];
        if (coverageRequested) {
          childArgs.push("--coverage");
        }

        const result = spawnSync(process.execPath, childArgs, {
          cwd: packageRoot,
          stdio: "inherit",
          shell: false
        });

        if ((result.status ?? 0) !== 0) {
          failed = true;
        }
      }
    } else {
    const root0408TestFiles = await collectRoot0408TestFiles(root0408TestsRoot);
    const filters = resolveRoot0408Filters({
      args: cliArgs,
      root0408TestFiles
    });

    await rm(rootTempRoot, { recursive: true, force: true });
    await mkdir(rootTempRoot, { recursive: true });

    if (shouldUse0408OnlyWorkspaceTests(filteredArgs, rootArgs)) {
      const normalizedFilters = filters.map(normalizeFilterPath);

      if (normalizedFilters.length > 1) {
        for (const filter of normalizedFilters) {
          const childArgs = ["./scripts/run-vitest.mjs", "run", filter];
          if (coverageRequested) {
            childArgs.push("--coverage");
          }

          const result = spawnSync(process.execPath, childArgs, {
            cwd: packageRoot,
            stdio: "inherit",
            shell: false
          });

          if ((result.status ?? 0) !== 0) {
            failed = true;
          }
        }
      } else {
        const startVitest = await loadStartVitest();
        if (stageScriptsTree) {
          await copyTree(scriptsSourceRoot, scriptsTempRoot);
        }
        await copyTree(root0408Root, join(rootTempRoot, "0408"));
        if (stageWorkspaceSources) {
          await transpileTree(sharedSourceRoot, sharedTempRoot);
          await transpileTree(webSourceRoot, webTempRoot);
        }

        await rm(join(rootTempRoot, "tests", "0408"), { recursive: true, force: true });
        await mkdir(join(rootTempRoot, "tests", "0408"), { recursive: true });

        const selected0408TestFiles = new Set(normalizedFilters);
        await transpileTree(
          root0408TestsRoot,
          join(rootTempRoot, "tests", "0408"),
          (_, outPath) => {
            const relativeOutPath = normalizeFilterPath(relative(rootTempRoot, outPath));
            return (
              !relativeOutPath.endsWith(".test.js") ||
              selected0408TestFiles.has(relativeOutPath)
            );
          }
        );

        await startVitest(
          "test",
          normalizedFilters,
          {
            root: rootTempRoot,
            run: true,
            environment: "node",
            ...(coverageRequested ? { coverage: scoped0408CoverageConfig } : {}),
            pool: "threads",
            poolOptions: {
              threads: {
                singleThread: true,
                isolate: true
              },
              forks: {
                singleFork: true,
                isolate: false
              }
            }
          },
          {
            resolve: {
              alias: {
                ...(stageWorkspaceSources
                  ? {
                      "@sendly/shared": join(sharedTempRoot, "index.js"),
                      googleapis: join(webNodeModulesRoot, "googleapis")
                    }
                  : {})
              },
              preserveSymlinks: true
            }
          }
        );

        if ((process.exitCode ?? 0) !== 0) {
          failed = true;
        }
      }
      } else {
        const startVitest = await loadStartVitest();
        const exactRootWorkspaceFiles = rootArgs.every(isExactRootWorkspaceFileArg);
        if (exactRootWorkspaceFiles) {
          const exactRootWorkspaceSubtrees = resolveExactRootWorkspaceSubtrees({
            args: rootArgs
          });

          if (exactRootWorkspaceSubtrees.length > 1) {
            for (const exactRootWorkspaceSubtree of exactRootWorkspaceSubtrees) {
              const subtreeFilters = workspaceFilters.filter(
                (filter) =>
                  filter.startsWith(`${exactRootWorkspaceSubtree}/`) &&
                  extname(filter) === ".js"
              );
              const childArgs = ["./scripts/run-vitest.mjs", "run", ...subtreeFilters];
              if (coverageRequested) {
                childArgs.push("--coverage");
              }

              const result = spawnSync(process.execPath, childArgs, {
                cwd: packageRoot,
                stdio: "inherit",
                shell: false
              });

              if ((result.status ?? 0) !== 0) {
                failed = true;
              }
            }
          } else {
            const selectedWorkspaceTestFiles = new Set(
              workspaceFilters.filter(
                (filter) => filter.startsWith("tests/") && extname(filter) === ".js"
              )
            );

            for (const exactRootWorkspaceSubtree of exactRootWorkspaceSubtrees) {
              const exactRootWorkspaceSourceRoot = join(workspaceRoot, exactRootWorkspaceSubtree);
              const exactRootWorkspaceOutputRoot = join(
                rootTempRoot,
                exactRootWorkspaceSubtree
              );

              await transpileTree(
                exactRootWorkspaceSourceRoot,
                exactRootWorkspaceOutputRoot,
                (_, outPath) => {
                  const relativeOutPath = normalizeFilterPath(relative(rootTempRoot, outPath));
                  return (
                    !relativeOutPath.endsWith(".test.js") ||
                    selectedWorkspaceTestFiles.has(relativeOutPath)
                  );
                }
              );
            }

            if (stageScriptsTree) {
              await copyTree(scriptsSourceRoot, scriptsTempRoot);
            }
            await copyTree(root0408Root, join(rootTempRoot, "0408"));
            if (stageWorkspaceSources) {
              await transpileTree(sharedSourceRoot, sharedTempRoot);
              await transpileTree(webSourceRoot, webTempRoot);
            }

            await startVitest(
              "test",
              workspaceFilters,
              {
                root: rootTempRoot,
                run: true,
                environment: "node",
                ...(coverageRequested ? { coverage: scoped0408CoverageConfig } : {}),
                pool: "threads",
                poolOptions: {
                  threads: {
                    singleThread: true,
                    isolate: true
                  },
                  forks: {
                    singleFork: true,
                    isolate: false
                  }
                }
              },
              {
                resolve: {
                  alias: {
                    ...(stageWorkspaceSources
                      ? {
                          "@sendly/shared": join(sharedTempRoot, "index.js"),
                          googleapis: join(webNodeModulesRoot, "googleapis")
                        }
                      : {})
                  },
                  preserveSymlinks: true
                }
              }
            );

            if ((process.exitCode ?? 0) !== 0) {
              failed = true;
            }
          }
        } else {
          await transpileTree(rootTestsRoot, join(rootTempRoot, "tests"));
        }
        if (stageScriptsTree) {
          await copyTree(scriptsSourceRoot, scriptsTempRoot);
        }
        await copyTree(root0408Root, join(rootTempRoot, "0408"));
        if (stageWorkspaceSources) {
          await transpileTree(sharedSourceRoot, sharedTempRoot);
          await transpileTree(webSourceRoot, webTempRoot);
        }

        await startVitest(
          "test",
          workspaceFilters,
          {
            root: rootTempRoot,
            run: true,
            environment: "node",
            ...(coverageRequested ? { coverage: scoped0408CoverageConfig } : {}),
            pool: "threads",
            poolOptions: {
              threads: {
                singleThread: true,
                isolate: true
              },
              forks: {
                singleFork: true,
                isolate: false
              }
            }
          },
          {
            resolve: {
              alias: {
                ...(stageWorkspaceSources
                  ? {
                      "@sendly/shared": join(sharedTempRoot, "index.js"),
                      googleapis: join(webNodeModulesRoot, "googleapis")
                    }
                  : {})
              },
              preserveSymlinks: true
            }
          }
        );

        if ((process.exitCode ?? 0) !== 0) {
          failed = true;
        }
    }
    }
  }

  for (const target of packageArgsByTarget) {
    const result = spawnSync(
      "pnpm.cmd",
      [
        "--filter",
        target.filter,
        "vitest",
        ...target.args,
        ...(coverageRequested ? ["--coverage"] : [])
      ],
      {
        cwd: packageRoot,
        stdio: "inherit",
        shell: false
      }
    );

    if ((result.status ?? 0) !== 0) {
      failed = true;
    }
  }

  process.exitCode = failed ? 1 : 0;
}

async function collectRoot0408TestFiles(root) {
  const entries = [];
  await collectTsFiles(root, entries);
  return entries
    .filter((file) => file.endsWith(".test.ts") || file.endsWith(".test.tsx"))
    .map((file) =>
      join(
        "tests",
        "0408",
        relative(root, file).replace(/\.tsx?$/, ".js")
      )
    )
    .sort();
}

async function collectRootWorkspaceTestFiles(root) {
  const entries = [];
  await collectTsFiles(root, entries);
  return entries
    .filter((file) => file.endsWith(".test.ts") || file.endsWith(".test.tsx"))
    .map((file) => normalizeFilterPath(relative(workspaceRoot, file).replace(/\.tsx?$/, ".js")))
    .sort();
}

function shouldUse0408OnlyWorkspaceTests(filteredArgs, rootArgs) {
  if (filteredArgs.length === 0) {
    return false;
  }

  if (rootArgs.length === 0) {
    return false;
  }

  return rootArgs.every(
    (arg) => arg === "tests/0408" || arg.startsWith("tests/0408/")
  );
}

function normalizeFilterPath(value) {
  return value.replace(/\\/g, "/");
}

async function collectTsFiles(root, result) {
  const items = await readdir(root, { withFileTypes: true });
  for (const item of items) {
    if (["node_modules", ".vitest-tmp", ".next", "coverage"].includes(item.name)) {
      continue;
    }

    const fullPath = join(root, item.name);
    if (item.isDirectory()) {
      await collectTsFiles(fullPath, result);
      continue;
    }

    if (
      (extname(item.name) === ".ts" || extname(item.name) === ".tsx") &&
      !item.name.endsWith(".d.ts")
    ) {
      result.push(fullPath);
    }
  }
}

async function transpileTree(sourceRoot, outputRoot, shouldInclude = () => true) {
  const ts = await loadTypeScript();
  const entries = [];
  await collectTsFiles(sourceRoot, entries);
  await Promise.all(
    entries.map(async (sourcePath) => {
      const outPath = join(
        outputRoot,
        relative(sourceRoot, sourcePath).replace(/\.tsx?$/, ".js")
      );
      if (!shouldInclude(sourcePath, outPath)) {
        return;
      }

      const source = await readFile(sourcePath, "utf8");
      const output = ts.transpileModule(source, {
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.ESNext,
          jsx: ts.JsxEmit.ReactJSX,
          esModuleInterop: true
        },
        fileName: sourcePath
      });

      await mkdir(dirname(outPath), { recursive: true });
      await writeFile(outPath, output.outputText, "utf8");
    })
  );
}

async function copyTree(sourceRoot, outputRoot) {
  const entries = [];
  await collectCopyableFiles(sourceRoot, entries);
  await Promise.all(
    entries.map(async (sourcePath) => {
      const source = await readFile(sourcePath, "utf8");
      const outPath = join(outputRoot, relative(sourceRoot, sourcePath));
      await mkdir(dirname(outPath), { recursive: true });
      await writeFile(outPath, source, "utf8");
    })
  );
}

async function collectCopyableFiles(root, result) {
  const items = await readdir(root, { withFileTypes: true });
  for (const item of items) {
    if (["node_modules", ".vitest-tmp", ".next", "coverage"].includes(item.name)) {
      continue;
    }

    const fullPath = join(root, item.name);
    if (item.isDirectory()) {
      await collectCopyableFiles(fullPath, result);
      continue;
    }

    if ([".js", ".mjs", ".html", ".json"].includes(extname(item.name))) {
      result.push(fullPath);
    }
  }
}

async function loadStartVitest() {
  if (!startVitestPromise) {
    startVitestPromise = import("vitest/node").then((module) => module.startVitest);
  }

  return startVitestPromise;
}

async function loadTypeScript() {
  if (!typeScriptPromise) {
    typeScriptPromise = import("typescript").then((module) => module.default);
  }

  return typeScriptPromise;
}

function hasGlobChars(value) {
  return (
    value.includes("*") ||
    value.includes("?") ||
    value.includes("[") ||
    value.includes("]") ||
    value.includes("{") ||
    value.includes("}")
  );
}
