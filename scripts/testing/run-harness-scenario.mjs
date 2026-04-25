import { mkdtempSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import { writeScenarioArtifacts } from "./write-scenario-artifacts.mjs";

const workspaceRoot = process.cwd();

function rewriteRelativeJsImports(source) {
  return source.replace(/(from\s+['"])(\.\.?[^'"]+)(['"])/g, (_match, prefix, spec, suffix) => {
    if (!spec.startsWith(".")) {
      return `${prefix}${spec}${suffix}`;
    }

    if (/\.[cm]?js$/.test(spec)) {
      return `${prefix}${spec}${suffix}`;
    }

    if (/\.[tj]sx?$/.test(spec)) {
      return `${prefix}${spec.replace(/\.[tj]sx?$/, ".js")}${suffix}`;
    }

    return `${prefix}${spec}.js${suffix}`;
  });
}

export function collectScenarioSourceFiles(root = workspaceRoot) {
  const sourceRoots = [
    resolve(root, "tests/0408/helpers"),
    resolve(root, "tests/0408/scenarios")
  ];
  const discovered = [];

  for (const sourceRoot of sourceRoots) {
    walkSourceRoot(sourceRoot);
  }

  return discovered.sort((left, right) => left.localeCompare(right));

  function walkSourceRoot(currentRoot) {
    let entries;
    try {
      entries = readdirSync(currentRoot, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
      const fullPath = join(currentRoot, entry.name);
      if (entry.isDirectory()) {
        walkSourceRoot(fullPath);
        continue;
      }

      if (!entry.isFile()) {
        continue;
      }

      if (!/\.tsx?$/.test(entry.name) || /\.test\.tsx?$/.test(entry.name)) {
        continue;
      }

      discovered.push(relative(root, fullPath).replace(/\\/g, "/"));
    }
  }
}

export function compileScenarioRuntime(tempRoot, root = workspaceRoot, sourceFiles = collectScenarioSourceFiles(root)) {
  writeFileSync(join(tempRoot, "package.json"), JSON.stringify({ type: "module" }, null, 2), "utf8");

  for (const sourceRelativePath of sourceFiles) {
    const sourcePath = resolve(root, sourceRelativePath);
    const source = readFileSync(sourcePath, "utf8");
    const output = ts.transpileModule(source, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        esModuleInterop: true
      },
      fileName: sourcePath
    });

    const outputPath = join(tempRoot, sourceRelativePath).replace(/\.tsx?$/, ".js");
    mkdirSync(dirname(outputPath), { recursive: true });
    writeFileSync(outputPath, rewriteRelativeJsImports(output.outputText), "utf8");
  }
}

export async function main(argv = process.argv) {
  const options = parseArgs(argv.slice(2));

  if (options.help) {
    process.stdout.write(
      [
        "Usage: node scripts/testing/run-harness-scenario.mjs <scenario-name> [--workspace-root path] [--artifact-root path]",
        "",
        "Runs the local harness scenario and writes artifacts under artifacts/0408/<scenario>/."
      ].join("\n")
    );
    return;
  }

  const tempRoot = mkdtempSync(join(tmpdir(), "sendly-0408-runner-"));
  const resolvedWorkspaceRoot = options.workspaceRoot ?? workspaceRoot;
  compileScenarioRuntime(tempRoot, resolvedWorkspaceRoot);

  const scenarioModule = await import(
    pathToFileURL(join(tempRoot, "tests/0408/scenarios/shared-catalog.js")).href
  );
  const runnerModule = await import(pathToFileURL(join(tempRoot, "tests/0408/helpers/run-scenario.js")).href);
  const scenarios = scenarioModule.loadSharedScenarioCatalog(resolvedWorkspaceRoot);
  const scenario = scenarios.find((item) => item.name === options.scenarioName);
  if (!scenario) {
    throw new Error(`Unknown scenario: ${options.scenarioName}`);
  }
  const report = runnerModule.serializeHarnessScenarioReport(
    runnerModule.runHarnessScenario(scenario, { workspaceRoot: resolvedWorkspaceRoot })
  );
  writeScenarioArtifacts({
    root: options.artifactRoot ?? resolvedWorkspaceRoot,
    scenarioName: scenario.name,
    report
  });

  if (!options.quiet) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  }
}

function parseArgs(argv) {
  const result = {};

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === "--workspace-root") {
      result.workspaceRoot = argv[++index];
      continue;
    }

    if (arg === "--artifact-root") {
      result.artifactRoot = argv[++index];
      continue;
    }

    if (arg === "--help" || arg === "-h") {
      result.help = true;
      continue;
    }

    if (arg === "--quiet") {
      result.quiet = true;
      continue;
    }

    if (!result.scenarioName) {
      result.scenarioName = arg;
      continue;
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  return result;
}

const directExecutionUrl = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : null;
if (directExecutionUrl && import.meta.url === directExecutionUrl) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
