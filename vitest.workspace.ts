import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineWorkspace } from "vitest/config";

const workspaceRoot = dirname(fileURLToPath(import.meta.url));
const sharedEntry = resolve(workspaceRoot, "packages/shared/src/index.ts");

export default defineWorkspace([
  {
    test: {
      name: "0408",
      include: ["tests/0408/**/*.test.ts", "tests/0408/**/*.test.js"],
      environment: "node",
      coverage: {
        provider: "v8",
        enabled: true,
        all: true,
        reporter: ["text"],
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
      }
    }
  },
  {
    test: {
      name: "integration",
      include: ["tests/integration/**/*.test.ts"],
      environment: "node"
    },
    resolve: {
      alias: {
        "@sendly/shared": sharedEntry
      }
    }
  },
  {
    test: {
      name: "web",
      include: ["apps/web/tests/**/*.test.ts?(x)"],
      environment: "jsdom"
    },
    resolve: {
      alias: {
        "@sendly/shared": sharedEntry
      }
    }
  },
  {
    test: {
      name: "@sendly/shared",
      include: ["packages/shared/tests/**/*.test.ts"],
      environment: "node"
    }
  }
]);
