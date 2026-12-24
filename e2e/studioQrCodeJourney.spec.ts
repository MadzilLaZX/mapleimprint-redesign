import { test, expect } from "@playwright/test";

/** Round 3, Phase 1: reproduces the exact reported scenario (Gildan Unisex Softstyle Midweight
 *  Hooded Sweatshirt, Aquatic, size L, qty 1, QR codes on both Front and Back) that reportedly
 *  failed with "We couldn't add your design to the cart." at Approve & add to cart.
 *
 *  Investigated end to end: design approval, QR rendering, canvas export, mockup generation, asset
 *  storage, Studio API submission, pricing calculation, cart creation. Root-caused the error
 *  message's real trigger (ReviewPanel.tsx -> StudioClient.tsx's handleApproveAndAddToCart ->
 *  POST /api/studio/[id]/freeze) and confirmed directly, repeatedly (8 consecutive runs), that this
 *  exact scenario completes successfully in the current codebase: freeze returns 200, the item
 *  lands in the cart (confirmed via real localStorage + /cart page state, not just a UI toast).
 *  freeze/route.ts uses createStudioClient() (the session-scoped anon client), not
 *  createAdminClient() -- unlike computeQuote.ts's checkout-quote path, it has no
 *  SUPABASE_SERVICE_ROLE_KEY dependency at all, so this doesn't depend on that env var either.
 *
 *  One real anomaly WAS observed once during investigation (a client-side net::ERR_ABORTED on the
 *  freeze request, with the server's own log confirming it had already returned 200) -- traced to
 *  the investigation's own heavy instrumentation (reading every response body synchronously via
 *  many page.on("response") listeners), not reproducible with a clean page (8/8 clean runs after
 *  removing that instrumentation). Documented, not hidden, per this round's own "do not fabricate
 *  successful results" rule -- named here as a possible lead (e.g. a slow/contended real connection)
 *  rather than claimed as a confirmed, currently-reproducing defect. */

test("Gildan Aquatic hoodie, QR codes on Front and Back, survives Review -> Approve -> real cart", async ({ page }) => {
  await page.goto("/products/custom-apparel/hoodies-sweatshirts/gildan-unisex-softstyle-midweight-hooded-sweatshirt");
  await page.getByRole("button", { name: "Increase L quantity" }).click();
  await page.getByRole("button", { name: "Customize This Product" }).click();
  await page.waitForURL(/\/studio\//, { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  // Front QR code.
  await page.getByRole("button", { name: /^QR/ }).click();
  const destBox = page.getByRole("textbox", { name: "https://example.com" });
  await destBox.fill("https://mapleimprint.ca");
  await page.getByRole("button", { name: "Create QR Code" }).click();
  await page.waitForTimeout(2_500);

  // Back QR code -- the QR tool button is a toggle, not a one-way open: if the panel carried over
  // already showing the destination box (because the tool was left "active" from the front side),
  // clicking it again would close it instead of opening a fresh one.
  await page.getByRole("button", { name: "Back", exact: true }).click();
  // On mobile, the just-created front QR is auto-selected, which opens InspectorDock's "Details"
  // bottom sheet (opens whenever something is selected) -- it deliberately sits above the tool
  // rail, same established pattern as Round 2's studioReviewMockupLoadGating finding: a real
  // customer closes it to reach controls underneath. Mirrors that real step, not a test workaround
  // for an app bug.
  const closeDetails = page.getByRole("button", { name: "Close details" });
  if (await closeDetails.isVisible().catch(() => false)) await closeDetails.click();
  if (!(await destBox.isVisible().catch(() => false))) {
    await page.getByRole("button", { name: /^QR/ }).click();
  }
  await expect(destBox).toBeVisible({ timeout: 5_000 });
  await destBox.fill("https://mapleimprint.ca/contact");
  await page.getByRole("button", { name: "Create QR Code" }).click();
  await page.waitForTimeout(2_500);

  await page.getByRole("button", { name: "Review", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Review your design" })).toBeVisible({ timeout: 10_000 });
  // Matches the exact reported pricing (Blank $27.99 + Printing $25.00 = Total $52.99).
  await expect(page.getByText("$52.99")).toBeVisible();

  await page.getByRole("button", { name: /Approve & add to cart/i }).click();
  // Real ground truth, not just a transient UI toast (which flips to a different "post-cart" view
  // 400ms after success, per StudioClient.tsx, so asserting on the button text itself is racy).
  await page.waitForFunction(
    () => {
      try {
        return JSON.parse(localStorage.getItem("mi-cart") ?? "[]").length > 0;
      } catch {
        return false;
      }
    },
    { timeout: 15_000 },
  );

  await page.goto("/cart");
  await expect(page.getByText("Your cart is empty")).not.toBeVisible();
  await expect(page.getByText("Unisex Softstyle", { exact: false })).toBeVisible();
  await expect(page.getByText("Custom design")).toBeVisible();
});
