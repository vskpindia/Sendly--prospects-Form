import { expect, test } from "@playwright/test";

test("prospect can submit the branded referral form against fake providers", async ({
  page
}) => {
  await page.route("**/api/referrals/submit", async (route) => {
    await route.fulfill({
      status: 202,
      json: { status: "Accepted", confirmationStatus: "Queued" }
    });
  });

  await page.goto("/?ref=abc123456789def0");
  await page.getByLabel("Full Name").fill("Ava Stone");
  await page.getByLabel("Phone Number").fill("+15551234567");
  await page.getByLabel("Email Address").fill("ava@example.com");
  await page.getByLabel("Home Address").fill("123 Home St");
  await page.getByLabel("Property Address").fill("1 Main St");
  await page.locator('input[name="isPrimaryPropertyProtest"][value="Yes"]').click();
  await page.locator('input[name="hasAdditional"][value="No"]').click();
  await page.locator('input[name="submitterRole"][value="Property Owner"]').click();
  await page.getByLabel(/^I agree to the/).click();
  await page.getByLabel("Verification").fill("turnstile-accept-fixture");
  await page.getByRole("button", { name: /submit/i }).click();

  await expect(page.getByRole("heading", { name: /thanks/i })).toBeVisible();
  await expect(page.getByText(/confirmation is pending/i)).toBeVisible();
});

test("shows an invalid referral link page for a malformed token", async ({
  page
}) => {
  await page.goto("/?ref=BAD!TOKEN");

  await expect(
    page.getByRole("heading", { name: /invalid referral link/i })
  ).toBeVisible();
  await expect(
    page.getByText(/please check the link and try again/i)
  ).toBeVisible();

  // The form should NOT be rendered
  await expect(page.getByLabel("Full Name")).not.toBeVisible();
});

test("displays an error message when the fraud challenge token is rejected", async ({
  page
}) => {
  await page.route("**/api/referrals/submit", async (route) => {
    await route.fulfill({
      status: 400,
      json: { status: "Rejected", reasons: ["fraud_challenge_failed"] }
    });
  });

  await page.goto("/?ref=abc123456789def0");
  await page.getByLabel("Full Name").fill("Ava Stone");
  await page.getByLabel("Phone Number").fill("+15551234567");
  await page.getByLabel("Email Address").fill("ava@example.com");
  await page.getByLabel("Home Address").fill("123 Home St");
  await page.getByLabel("Property Address").fill("1 Main St");
  await page.locator('input[name="isPrimaryPropertyProtest"][value="Yes"]').click();
  await page.locator('input[name="hasAdditional"][value="No"]').click();
  await page.locator('input[name="submitterRole"][value="Property Owner"]').click();
  await page.getByLabel(/^I agree to the/).click();
  await page.getByLabel("Verification").fill("turnstile-reject-fixture");
  await page.getByRole("button", { name: /submit/i }).click();

  await expect(page.getByText(/couldn't submit/i)).toBeVisible();

  // The form should remain visible so the user can retry
  await expect(page.getByLabel("Full Name")).toBeVisible();
  // The success heading should NOT appear
  await expect(
    page.getByRole("heading", { name: /thanks/i })
  ).not.toBeVisible();
});

test("submit button shows loading state and prevents double-click", async ({
  page
}) => {
  // Delay the mock response to ensure loading state shows
  await page.route("**/api/referrals/submit", async (route) => {
    // Wait for 1s to simulate loading
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.fulfill({
      status: 202,
      json: { status: "Accepted" }
    });
  });

  await page.goto("/?ref=abc123456789def0");
  await page.getByLabel("Full Name").fill("Ava Stone");
  await page.getByLabel("Phone Number").fill("+15551234567");
  await page.getByLabel("Email Address").fill("ava@example.com");
  await page.getByLabel("Home Address").fill("123 Home St");
  await page.getByLabel("Property Address").fill("1 Main St");
  await page.locator('input[name="isPrimaryPropertyProtest"][value="Yes"]').click();
  await page.locator('input[name="hasAdditional"][value="No"]').click();
  await page.locator('input[name="submitterRole"][value="Property Owner"]').click();
  await page.getByLabel(/^I agree to the/).click();
  await page.getByLabel("Verification").fill("turnstile-accept-fixture");

  const submitButton = page.getByRole("button", { name: /submit/i });
  await submitButton.click();

  // Button should briefly show "Submitting..." and be disabled
  await expect(submitButton).toBeDisabled();
});
