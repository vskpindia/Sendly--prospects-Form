import { defineConfig } from "@playwright/test";
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));

// Load apps/web/.env.local so GOOGLE_SERVICE_ACCOUNT_KEY, SENDLY_SIGNING_SECRET,
// SENDLY_APPS_SCRIPT_URL etc. are available during live E2E runs without
// requiring the user to re-export them in the shell.
function loadDotEnvLocal() {
  const envPath = resolve(__dirname, "apps/web/.env.local");
  if (!existsSync(envPath)) return;
  const raw = readFileSync(envPath, "utf8");
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let value = trimmed.slice(eqIdx + 1).trim();
    // Strip surrounding quotes if present
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    // Only set if not already defined (shell vars take precedence)
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

loadDotEnvLocal();


export default defineConfig({
  testDir: "./tests/e2e",
  // When running live E2E against the GAS sandbox:
  //   - Workers=1 prevents multiple concurrent GAS invocations from
  //     saturating the single-instance sandbox and causing lock timeouts
  //   - Timeout=60s covers GAS cold-starts (10-15 s) + LockService wait
  workers: process.env.LIVE_E2E === "true" ? 1 : undefined,
  timeout: process.env.LIVE_E2E === "true" ? 60_000 : 30_000,
  use: {
    baseURL: "http://127.0.0.1:3000",
  },
});
