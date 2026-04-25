"use client";

import { useState, type FormEvent } from "react";
import type { PublicConfig } from "../adapters/public-config/public-config-provider";
import FraudChallengeField from "./FraudChallengeField";

export interface ReferralFormProps {
  referralToken: string;
  publicConfig: PublicConfig;
}

const SUBMITTER_ROLES = [
  { value: "Property Owner", label: "The property owner" },
  {
    value: "Authorized Manager",
    label:
      "A proprietary manager authorized to designate agents for the owner"
  },
  {
    value: "Authorized Representative",
    label:
      "Other person authorized to act on behalf of the owner other than the person designated as agent"
  }
] as const;

export default function ReferralForm({
  referralToken,
  publicConfig
}: ReferralFormProps) {
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "error">(
    "idle"
  );
  const [message, setMessage] = useState<string | null>(null);

  const [isPrimaryProtest, setIsPrimaryProtest] = useState<string>("");
  const [hasAdditional, setHasAdditional] = useState<string>("");
  const [additionalProperties, setAdditionalProperties] = useState<string[]>([]);
  const [submitterRole, setSubmitterRole] = useState<string>("");
  const [termsAgreed, setTermsAgreed] = useState(false);
  const [termsAgreedAt, setTermsAgreedAt] = useState<string>("");

  function handleAddProperty() {
    setAdditionalProperties((prev) => [...prev, ""]);
  }

  function handleRemoveProperty(index: number) {
    setAdditionalProperties((prev) => prev.filter((_, i) => i !== index));
  }

  function handlePropertyChange(index: number, value: string) {
    setAdditionalProperties((prev) =>
      prev.map((item, i) => (i === index ? value : item))
    );
  }

  function handleTermsChange(checked: boolean) {
    setTermsAgreed(checked);
    setTermsAgreedAt(checked ? new Date().toISOString() : "");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("submitting");
    setMessage(null);

    const formData = new FormData(event.currentTarget);
    const payload = {
      referralToken: formData.get("referralToken") as string,
      challengeToken: formData.get("challengeToken") as string,
      name: formData.get("name") as string,
      email: formData.get("email") as string,
      phone: formData.get("phone") as string,
      mailingAddress: formData.get("mailingAddress") as string,
      propertyAddress: formData.get("propertyAddress") as string,
      isPrimaryPropertyProtest: isPrimaryProtest,
      additionalProperties: additionalProperties.filter(Boolean),
      submitterRole,
      selfReportedReferral: (formData.get("selfReportedReferral") as string) || "",
      termsAgreedAt,
      website: formData.get("website") as string
    };

    try {
      const response = await fetch("/api/referrals/submit", {
        method: "POST",
        headers: {
          "content-type": "application/json"
        },
        body: JSON.stringify(payload)
      });
      const body = (await response.json()) as {
        status?: string;
        confirmationStatus?: string;
        reasons?: string[];
      };

      if (response.ok && body.status === "Accepted") {
        setStatus("success");
        setMessage(
          body.confirmationStatus === "NotQueued"
            ? "Thanks. Your submission is in, and confirmation will be handled manually."
            : "Thanks. Your submission is in and confirmation is pending."
        );
        return;
      }

      setStatus("error");
      setMessage(
        body.reasons?.[0]
          ? `We couldn't submit your request: ${body.reasons[0]}.`
          : "We couldn't submit your request. Please try again."
      );
    } catch {
      setStatus("error");
      setMessage("We couldn't submit your request. Please try again.");
    }
  }

  return (
    <main className="referral-shell">
      <section className="referral-card">
        <p className="eyebrow">Referral intake</p>
        <h1>{publicConfig.companyName}</h1>
        <p>{publicConfig.formIntro}</p>

        {status === "success" ? (
          <div className="submission-status" aria-live="polite">
            <h2>Thanks</h2>
            <p>{message}</p>
          </div>
        ) : null}

        {status !== "success" ? (
          <form className="referral-form" onSubmit={handleSubmit}>
            <input
              name="referralToken"
              type="hidden"
              value={referralToken}
              readOnly
            />

            {/* Section 1: Your Information */}
            <fieldset className="form-section">
              <legend>Your Information</legend>

              <label htmlFor="name">Full Name</label>
              <input id="name" name="name" type="text" required />

              <label htmlFor="phone">Phone Number</label>
              <input id="phone" name="phone" type="tel" required />

              <label htmlFor="email">Email Address</label>
              <input id="email" name="email" type="email" required />

              <label htmlFor="mailingAddress">Home Address</label>
              <input
                id="mailingAddress"
                name="mailingAddress"
                type="text"
                required
              />
            </fieldset>

            {/* Section 2: Property to Protest */}
            <fieldset className="form-section">
              <legend>Property to Protest</legend>

              <label htmlFor="propertyAddress">Property Address</label>
              <input
                id="propertyAddress"
                name="propertyAddress"
                type="text"
                required
              />

              <div className="radio-group">
                <p className="radio-label">
                  Is this the property you want to protest?
                </p>
                <label className="radio-option">
                  <input
                    type="radio"
                    name="isPrimaryPropertyProtest"
                    value="Yes"
                    checked={isPrimaryProtest === "Yes"}
                    onChange={() => setIsPrimaryProtest("Yes")}
                    required
                  />
                  <span>Yes</span>
                </label>
                <label className="radio-option">
                  <input
                    type="radio"
                    name="isPrimaryPropertyProtest"
                    value="No"
                    checked={isPrimaryProtest === "No"}
                    onChange={() => setIsPrimaryProtest("No")}
                  />
                  <span>No</span>
                </label>
              </div>

              <div className="radio-group">
                <p className="radio-label">
                  Do you have additional properties to protest?
                </p>
                <label className="radio-option">
                  <input
                    type="radio"
                    name="hasAdditional"
                    value="Yes"
                    checked={hasAdditional === "Yes"}
                    onChange={() => {
                      setHasAdditional("Yes");
                      if (additionalProperties.length === 0) {
                        setAdditionalProperties([""]);
                      }
                    }}
                  />
                  <span>Yes</span>
                </label>
                <label className="radio-option">
                  <input
                    type="radio"
                    name="hasAdditional"
                    value="No"
                    checked={hasAdditional === "No"}
                    onChange={() => {
                      setHasAdditional("No");
                      setAdditionalProperties([]);
                    }}
                  />
                  <span>No</span>
                </label>
              </div>

              {hasAdditional === "Yes" ? (
                <div className="additional-properties">
                  {additionalProperties.map((addr, index) => (
                    <div key={index} className="additional-property-row">
                      <input
                        type="text"
                        placeholder={`Additional property address ${index + 1}`}
                        value={addr}
                        onChange={(e) =>
                          handlePropertyChange(index, e.target.value)
                        }
                        required
                      />
                      <button
                        type="button"
                        className="remove-property-btn"
                        onClick={() => handleRemoveProperty(index)}
                        aria-label={`Remove property ${index + 1}`}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="add-property-btn"
                    onClick={handleAddProperty}
                  >
                    + Add another property
                  </button>
                </div>
              ) : null}
            </fieldset>

            {/* Section 3: Your Role */}
            <fieldset className="form-section">
              <legend>The individual completing this form is</legend>

              <div className="radio-group">
                {SUBMITTER_ROLES.map((role) => (
                  <label key={role.value} className="radio-option">
                    <input
                      type="radio"
                      name="submitterRole"
                      value={role.value}
                      checked={submitterRole === role.value}
                      onChange={() => setSubmitterRole(role.value)}
                      required
                    />
                    <span>{role.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            {/* Section 4: Referral */}
            <fieldset className="form-section">
              <legend>Referral</legend>

              <label htmlFor="selfReportedReferral">Who referred you?</label>
              <input
                id="selfReportedReferral"
                name="selfReportedReferral"
                type="text"
                placeholder="Optional"
              />
            </fieldset>

            {/* Section 5: Agreement */}
            <fieldset className="form-section">
              <legend>Agreement</legend>

              <label className="checkbox-option">
                <input
                  type="checkbox"
                  name="termsAgreed"
                  checked={termsAgreed}
                  onChange={(e) => handleTermsChange(e.target.checked)}
                  required
                />
                <span>
                  I agree to the{" "}
                  <a href="/terms" target="_blank" rel="noopener noreferrer">
                    Terms &amp; Conditions
                  </a>
                </span>
              </label>
            </fieldset>

            <FraudChallengeField />

            <label className="honeypot" htmlFor="website">
              Website
            </label>
            <input
              id="website"
              className="honeypot"
              name="website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
            />

            {message ? (
              <p className="submission-status error" aria-live="polite">
                {message}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={status === "submitting" || !termsAgreed}
            >
              {status === "submitting" ? "Submitting..." : "Submit"}
            </button>
          </form>
        ) : null}
      </section>
    </main>
  );
}
