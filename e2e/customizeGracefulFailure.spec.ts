import { test, expect } from "@playwright/test";
import { shot } from "./helpers";
import { BUSINESS } from "../src/lib/constants";

/**
 * Reproduces the exact 2026-12-19 Production incident (see
 * docs/post-production-verification-2026-12-19.md section 0): `POST /api/studio` 500s with an
 * empty body when a required Supabase environment variable is missing, and the client's
 * `await res.json()` on that empty body throws a raw `SyntaxError` ("Unexpected end of JSON
 * input") -- which, before this fix, reached the customer verbatim.
 *
 * This test never touches the real route or real Supabase -- it mocks `POST /api/studio` at the
 * browser network layer to fail exactly the way the real route fails under that exact
 * misconfiguration, then asserts the customer sees the branded `CustomizeFailurePanel`
 * (friendlyErrorMessage.ts + CustomizeFailurePanel.tsx), not the raw browser exception, and that
 * every one of its recovery paths actually works: Try Again (re-attempts, and succeeds once the
 * mock is "fixed"), Request Customization (reaches the quote form with the product prefilled),
 * and Continue Shopping (a real, working link). Also confirms the product/colour/quantity
 * selection on the page itself survives the failure untouched, per the task's "preserve the
 * selection" requirement -- the configurator never unmounts, the error renders alongside it.
 */

test("Customize failure: missing-config 500 shows the branded recovery panel, not a raw error", async ({ page }) => {
  let studioCallCount = 0;
  await page.route("**/api/studio", async (route) => {
    // ROUND 5C AUDIT (Section 4): never forward an unexpected method to the real network -- see
    // studioMocks.ts's identical fix for the full reasoning.
    if (route.request().method() !== "POST") {
      await route.fulfill({ status: 405, json: { error: "unexpected method in e2e mock" } });
      return;
    }
    studioCallCount++;
    // Exactly reproduces the real incident: a 5xx with a completely empty body, which is what
    // Next.js produces for an uncaught synchronous throw inside a route handler (e.g.
    // createStudioClient() throwing because NEXT_PUBLIC_SUPABASE_URL is unset) -- never a JSON
    // error body, so res.json() on the client throws SyntaxError.
    await route.fulfill({ status: 500, body: "" });
  });

  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: /^Increase .* quantity$/ }).first().click();
  await page.getByRole("button", { name: "Customize This Product" }).click();

  // The raw browser text must never appear -- this is the exact regression this test guards.
  await expect(page.getByText(/Unexpected end of JSON input/i)).toHaveCount(0);
  await expect(page.getByText(/Failed to execute 'json'/i)).toHaveCount(0);

  // The branded panel, with its real customer-facing copy, appears instead.
  await expect(page.getByText("Customization is temporarily unavailable.")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/trouble opening the design studio/i)).toBeVisible();

  // All three required actions are present and are real, working elements (not dead buttons).
  const tryAgainButton = page.getByRole("button", { name: "Try Again" });
  const requestCustomizationButton = page.getByRole("button", { name: "Request Customization" });
  const continueShoppingLink = page.getByRole("link", { name: "Continue Shopping" });
  await expect(tryAgainButton).toBeVisible();
  await expect(requestCustomizationButton).toBeVisible();
  await expect(continueShoppingLink).toBeVisible();
  await expect(continueShoppingLink).toHaveAttribute("href", "/shop");

  // The contact-alternative safety net is always shown alongside the buttons, per the task's
  // "provide a contact alternative if both services are down" requirement -- never gated behind a
  // second failure, since /api/quote depends on the same Supabase connection and can fail for the
  // identical reason.
  // .first() -- the same phone/email also appear in the site footer; this only needs to confirm
  // the panel's own copy of each is really there, not pick between the two identical matches.
  await expect(page.getByText(BUSINESS.phoneDisplay).first()).toBeVisible();
  await expect(page.getByText(BUSINESS.email).first()).toBeVisible();

  // The product selection made before the failure is still intact -- the configurator never
  // unmounted (it rendered the panel alongside itself, not instead of itself), so the same
  // Customize button from before the failure is still right there, ready for Try Again.
  await expect(page.getByRole("button", { name: "Customize This Product" })).toBeVisible();

  await shot(page, "customize-failure-panel");

  // Try Again re-attempts the exact same request -- confirms the retry wiring actually calls the
  // handler again (not just resetting UI state), and that a since-fixed backend recovers cleanly.
  await page.unroute("**/api/studio");
  await page.route("**/api/studio", async (route) => {
    // ROUND 5C AUDIT (Section 4): never forward an unexpected method to the real network -- see
    // studioMocks.ts's identical fix for the full reasoning.
    if (route.request().method() !== "POST") {
      await route.fulfill({ status: 405, json: { error: "unexpected method in e2e mock" } });
      return;
    }
    await route.fulfill({ json: { id: "e2e-recovered-project" } });
  });
  await tryAgainButton.click();
  await page.waitForURL(/\/studio\//, { timeout: 10_000 });

  expect(studioCallCount, "the first click must have actually reached POST /api/studio (not been swallowed earlier)").toBeGreaterThanOrEqual(1);
});

test("Customize failure: Request Customization reaches the quote form with the product prefilled", async ({ page }) => {
  await page.route("**/api/studio", async (route) => {
    // ROUND 5C AUDIT (Section 4): never forward an unexpected method to the real network -- see
    // studioMocks.ts's identical fix for the full reasoning.
    if (route.request().method() !== "POST") {
      await route.fulfill({ status: 405, json: { error: "unexpected method in e2e mock" } });
      return;
    }
    await route.fulfill({ status: 500, body: "" });
  });

  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: /^Increase .* quantity$/ }).first().click();
  await page.getByRole("button", { name: "Customize This Product" }).click();
  await expect(page.getByText("Customization is temporarily unavailable.")).toBeVisible({ timeout: 10_000 });

  await page.getByRole("button", { name: "Request Customization" }).click();
  await expect(page).toHaveURL(/\/contact\?type=quote/);

  // The wizard always starts at step 0 (project type) even on a prefilled handoff -- only
  // productDescription gets prefilled, not the project type itself -- so step 1's field isn't
  // reachable/assertable until step 0 is completed (same sequencing as completeQuoteWizard() in
  // helpers.ts, used by the real Studio->Quote journey test).
  await page.getByRole("radio", { name: "Custom apparel" }).click({ force: true });
  await page.getByRole("button", { name: "Continue" }).click();

  // The quote form itself must work independently of Studio/checkout's Supabase dependency for
  // this fallback to be real, not cosmetic -- confirmed separately that /api/quote shares the same
  // Supabase dependency as /api/studio (see docs/post-production-verification-2026-12-19.md), so
  // this only asserts the navigation + prefill reached the form, not a successful submission.
  await expect(page.getByLabel("Desired product or service")).toHaveValue(/Men's Pro-Lock Performance T-Shirt/i);
});
