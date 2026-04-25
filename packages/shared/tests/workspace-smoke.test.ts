import { describe, expect, it } from "vitest";
import { WORKSPACE_NAME } from "../src";

describe("shared workspace scaffold", () => {
  it("exports a named marker from the shared package", () => {
    expect(WORKSPACE_NAME).toBe("sendly-public-intake");
  });
});
