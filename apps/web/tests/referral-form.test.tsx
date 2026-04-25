import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ReferralForm from "../src/components/ReferralForm";

describe("ReferralForm", () => {
  it("renders the branded intake shell with required fields, token preservation, honeypot wiring, and challenge field", () => {
    render(
      <ReferralForm
        referralToken="abc123456789def0"
        publicConfig={{
          companyName: "Sendly Homes",
          formIntro: "Tell us about your project."
        }}
      />
    );

    expect(screen.getByText(/sendly homes/i)).toBeInTheDocument();
    expect(screen.getByText(/tell us about your project/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/first name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/last name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/phone/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/property address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/comments/i)).toBeInTheDocument();
    expect(screen.getByTestId("fraud-challenge-field")).toBeInTheDocument();
    expect(screen.getByLabelText(/website/i)).toHaveAttribute("tabindex", "-1");
    expect(screen.getByDisplayValue("abc123456789def0")).toBeInTheDocument();
  });
});
