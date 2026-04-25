import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Page from "../app/page";
import { mockPublicConfig } from "../src/fixtures/mock-adapter-fixtures";

describe("/", () => {
  it("renders for a well-formed token without requiring a web-readable referrer snapshot", async () => {
    const view = await Page({
      searchParams: Promise.resolve({ ref: "abc123456789def0" })
    } as never);

    render(view);
    expect(screen.getByText(mockPublicConfig.companyName)).toBeInTheDocument();
  });

  it("renders an invalid-token branch for malformed referral links", async () => {
    const view = await Page({
      searchParams: Promise.resolve({ ref: "short" })
    } as never);

    render(view);

    expect(screen.getByText(/invalid referral link/i)).toBeInTheDocument();
    expect(
      screen.getByText(/please check the link and try again/i)
    ).toBeInTheDocument();
  });
});
