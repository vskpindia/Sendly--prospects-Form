import { dirname, extname } from "node:path";

const packageTargets = [
  { filter: "@sendly/shared", prefix: "packages/shared/" },
  { filter: "web", prefix: "apps/web/" }
];

export function resolveVitestExecutionPlan({ packageRoot, args }) {
  const coverageRequested = args.some(isCoverageArg);
  const filteredArgs = args.filter((arg) => arg !== "run" && !isCoverageArg(arg));
  const workspaceRoot = isWorkspaceRoot(packageRoot);
  const stageWorkspaceSources =
    workspaceRoot &&
    filteredArgs.some((arg) => isRootWorkspaceRequestArg(arg) && !isRoot0408RequestArg(arg));
  const packageArgsByTarget =
    filteredArgs.length === 0
      ? packageTargets.map((target) => ({
          filter: target.filter,
          args: []
        }))
      : packageTargets
          .map((target) => ({
            filter: target.filter,
            args: filteredArgs.filter((arg) => !arg.includes("/") || arg.startsWith(target.prefix))
          }))
          .filter((target) => target.args.length > 0);

  return {
    coverageRequested,
    filteredArgs,
    isWorkspaceRoot: workspaceRoot,
    stageWorkspaceSources,
    packageArgsByTarget,
    stageScriptsTree: workspaceRoot,
    runPackageLocalTests: !workspaceRoot,
    runRootWorkspaceTests: workspaceRoot
  };
}

export function resolveRoot0408Filters({ args, root0408TestFiles }) {
  const filteredArgs = args.filter((arg) => arg !== "run" && !isCoverageArg(arg));
  const root0408Args = filteredArgs.filter(isRoot0408RequestArg);

  if (filteredArgs.length === 0 || root0408Args.includes("tests/0408")) {
    return root0408TestFiles;
  }

  if (root0408Args.some(is0408DirectoryOrGlobArg)) {
    return root0408TestFiles;
  }

  return root0408Args.map((arg) => normalizeRootFilter(arg));
}

export function normalizeRootWorkspaceFilter(filter) {
  return isRootWorkspaceRequestArg(filter)
    ? normalizeRootFilter(filter)
    : filter;
}

export function resolveExactRootWorkspaceSubtrees({ args }) {
  const filteredArgs = args.filter((arg) => arg !== "run" && !isCoverageArg(arg));
  const exactRootFiles = filteredArgs.filter(
    (arg) => isExactRootWorkspaceFileArg(arg) && !isRoot0408RequestArg(arg)
  );
  const subtrees = [];
  const seen = new Set();

  for (const file of exactRootFiles) {
    const subtree = dirname(normalizeRootWorkspaceFilter(file));
    if (seen.has(subtree)) {
      continue;
    }

    seen.add(subtree);
    subtrees.push(subtree);
  }

  return subtrees;
}

export function isRootWorkspaceRequestArg(arg) {
  return arg.startsWith("tests/");
}

export function isRoot0408RequestArg(arg) {
  return arg === "tests/0408" || arg.startsWith("tests/0408/");
}

export function is0408DirectoryOrGlobArg(arg) {
  return arg === "tests/0408" || hasGlobChars(arg);
}

export function isWorkspaceRoot(root) {
  return root.endsWith("Sendly") || root.endsWith("Sendly\\");
}

export function isCoverageArg(arg) {
  return arg === "--coverage" || arg.startsWith("--coverage=");
}

export function normalizeRootFilter(filter) {
  return filter.replace(/\.tsx?$/, ".js");
}

export function isExactRootWorkspaceFileArg(arg) {
  return isRootWorkspaceRequestArg(arg) && extname(arg) !== "" && !hasGlobChars(arg);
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
