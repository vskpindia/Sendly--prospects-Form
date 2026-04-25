import { describe, expect, it } from "vitest";
import { createAppsScriptHarness } from "./helpers/apps-script-harness";

describe("0408 client shim web app URL resolution", () => {
  it("prefers SENDLY_APPS_SCRIPT_URL when configured", () => {
    const harness = createAppsScriptHarness({
      scriptFiles: ["Constants.js", "PropertyService.js", "Setup.js"]
    });
    harness
      .setScriptProperty(
        "SENDLY_APPS_SCRIPT_URL",
        "https://script.google.com/macros/s/configured-deployment/exec"
      )
      .setScriptServiceUrl("https://script.google.com/macros/s/discovered-deployment/exec");

    expect(harness.call("resolveEngineWebAppUrl_")).toBe(
      "https://script.google.com/macros/s/configured-deployment/exec"
    );
  });

  it("falls back to the deployed service URL when SENDLY_APPS_SCRIPT_URL is absent", () => {
    const harness = createAppsScriptHarness({
      scriptFiles: ["Constants.js", "PropertyService.js", "Setup.js"]
    });
    harness.setScriptServiceUrl("https://script.google.com/macros/s/discovered-deployment/exec");

    expect(harness.call("resolveEngineWebAppUrl_")).toBe(
      "https://script.google.com/macros/s/discovered-deployment/exec"
    );
  });

  it("rejects malformed SENDLY_APPS_SCRIPT_URL values", () => {
    const harness = createAppsScriptHarness({
      scriptFiles: ["Constants.js", "PropertyService.js", "Setup.js"]
    });
    harness.setScriptProperty("SENDLY_APPS_SCRIPT_URL", "https://script.google.com");

    expect(() => harness.call("resolveEngineWebAppUrl_")).toThrow(
      "Invalid SENDLY_APPS_SCRIPT_URL script property"
    );
  });
});
