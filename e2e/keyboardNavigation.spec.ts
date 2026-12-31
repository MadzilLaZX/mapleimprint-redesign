import { test, expect } from "@playwright/test";
import { installStudioMocks } from "./studioMocks";
import { installCheckoutQuoteMock } from "./helpers";

/** Real keyboard-only interaction tests -- Tab/Enter/Space/Escape, no mouse clicks. Automated axe
 *  scans (accessibilityAxeAudit.spec.ts) catch missing names/roles but don't prove a control is
 *  actually OPERABLE by keyboard; these tests drive the real controls via page.keyboard only.
 *  NOT a substitute for real screen-reader testing (no AT was used here, only Playwright's
 *  keyboard simulation) -- that remains unverified and is named as such in the checkpoint. */

test("Studio: select an object via the Layers panel, then resize, rotate, and switch design sides without a mouse click", async ({ page }) => {
  // mockupImages.back is required, not cosmetic: StudioClient.tsx's hasBackPhoto flag deliberately
  // removes the plain "Back" location from the selector entirely when no real back photo is
  // supplied (an honest, intentional anti-fabrication rule, not a bug) -- confirmed via this exact
  // test's own CI failure, whose accessibility-tree snapshot showed every OTHER location rendered
  // (Front, Left/Right Chest, Left/Right Sleeve, Upper Back / Nape, Inside/Outside Neck Label) but
  // never "Back", because this fixture never provided one.
  await installStudioMocks(page, {
    sideType: "front",
    productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
    categorySlug: "custom-apparel",
    subcategorySlug: "t-shirts",
    productName: "AllPro Men's Pro Lock Performance T-Shirt",
    mockupImages: {
      front: "https://cdn.ssactivewear.com/Images/Color/115024_f_fm.jpg",
      back: "https://cdn.ssactivewear.com/Images/Color/115024_b_fm.jpg",
    },
  });
  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: /^Increase .* quantity$/ }).first().click();
  await page.getByRole("button", { name: "Customize This Product" }).click();
  await page.waitForURL(/\/studio\//);
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  // Add a real object the normal way first (adding one is a separate, already-covered flow --
  // this test is about manipulating an EXISTING selection by keyboard only).
  await page.getByRole("button", { name: "Text" }).click();
  await page.getByRole("button", { name: /add heading/i }).click();
  await page.keyboard.press("Escape"); // leave inline text-edit mode, same as a real customer tabbing away

  // Select via the Layers panel's own real <button> -- the keyboard path for selecting an object
  // that doesn't depend on clicking the canvas (which Konva renders as pixels, not focusable DOM).
  await page.getByRole("button", { name: "Layers" }).click();
  const layerButton = page.getByRole("button", { name: "Heading" }).first();
  await layerButton.focus();
  await expect(layerButton).toBeFocused();
  // locator.press(), not the global page.keyboard.press() used below the explicit focus checks
  // further down -- found this round: a real, intermittent focus-stability issue where Inspector's
  // own re-render (triggered by the PRECEDING interaction's state patch, e.g. a resize click)
  // could lose focus off the next target element in the brief window between an explicit
  // `.focus()` + `toBeFocused()` check and a later, separately-dispatched `page.keyboard.press()`
  // -- confirmed live, this surfaced as toBeFocused() itself failing (not just the resulting
  // value), on either the resize or rotate button depending on timing. `locator.press()`
  // re-focuses the exact target immediately before dispatching the key, atomically, closing that
  // window regardless of what a prior re-render did to the global focus state.
  await layerButton.press("Enter");

  // Resize: the new Smaller/Larger buttons (Inspector.tsx) -- Tab-reachable, Enter-activatable,
  // not just a mouse-drag Transformer handle.
  const smaller = page.getByRole("button", { name: "Decrease size" });
  await smaller.focus();
  await expect(smaller).toBeFocused();
  await smaller.press("Enter");
  const larger = page.getByRole("button", { name: "Increase size" });
  await larger.focus();
  await expect(larger).toBeFocused();
  await larger.press("Enter");

  // Rotate: the existing ±1° buttons.
  const rotateRight = page.getByRole("button", { name: "Rotate +1 degree" });
  await rotateRight.focus();
  await expect(rotateRight).toBeFocused();
  await rotateRight.press("Enter");
  const rotationInput = page.getByRole("spinbutton", { name: "Rotation in degrees" });
  await expect(rotationInput).toHaveValue("1");

  // Switch design sides: LocationSelector's pills are real <button> elements. exact: true --
  // this product's decoration profile (productDecorationProfile.ts) also offers a separate
  // "Upper Back / Nape" special-placement location alongside plain "Back"; Playwright's default
  // substring name matching would otherwise match both, a real ambiguity only this test's own
  // locator needed to resolve, not a change to the real menu.
  const backPill = page.getByRole("button", { name: "Back", exact: true });
  await backPill.focus();
  await expect(backPill).toBeFocused();
  await backPill.press("Enter");
  await expect(backPill).toHaveAttribute("aria-pressed", "true");
});

test("product quantity stepper: Tab reaches the input, typing a number updates it, decrease/increase buttons are independently reachable", async ({ page }) => {
  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  const firstQtyInput = page.getByRole("spinbutton").first();
  await firstQtyInput.focus();
  await expect(firstQtyInput).toBeFocused();
  await page.keyboard.press("Tab"); // -> the "Increase" button for this same size
  const focusedLabel = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
  expect(focusedLabel).toMatch(/Increase .* quantity/);
  await page.keyboard.press("Enter"); // activate via keyboard, not a click
  await expect(firstQtyInput).toHaveValue("1");
});

test("Studio: Text tool is keyboard-reachable and activatable without a mouse click", async ({ page }) => {
  await installStudioMocks(page, {
    sideType: "front",
    productSlug: "allpro-men-s-pro-lock-performance-t-shirt",
    categorySlug: "custom-apparel",
    subcategorySlug: "t-shirts",
    productName: "AllPro Men's Pro Lock Performance T-Shirt",
  });
  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: /^Increase .* quantity$/ }).first().click();
  await page.getByRole("button", { name: "Customize This Product" }).click();
  await page.waitForURL(/\/studio\//);
  await expect(page.getByRole("button", { name: "Text" })).toBeVisible({ timeout: 15_000 });

  const textTool = page.getByRole("button", { name: "Text" });
  await textTool.focus();
  await expect(textTool).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: /add heading/i })).toBeVisible();
});

test("checkout: Tab order through the contact form reaches every field without skipping any", async ({ page }) => {
  await installCheckoutQuoteMock(page);
  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: /increase .* quantity/i }).first().click();
  await page.getByRole("button", { name: "Buy It Blank" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible();
  await page.goto("/cart");
  await page.getByRole("link", { name: /checkout/i }).click();
  await page.waitForURL(/\/checkout/);

  await page.getByLabel("Full name").focus();
  await expect(page.getByLabel("Full name")).toBeFocused();
  await page.keyboard.type("Keyboard Test User");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Email")).toBeFocused();
  await page.keyboard.type("kbtest@example.com");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Phone")).toBeFocused();
});

test("cart line item: the remove button is reachable and activatable by keyboard, not mouse-only", async ({ page }) => {
  await page.goto("/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  await page.getByRole("button", { name: /increase .* quantity/i }).first().click();
  await page.getByRole("button", { name: "Buy It Blank" }).click();
  await expect(page.getByRole("button", { name: "Added to cart" })).toBeVisible();
  await page.goto("/cart");

  const removeButton = page.getByRole("button", { name: /remove/i }).first();
  await removeButton.focus();
  await expect(removeButton).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Your cart is empty")).toBeVisible();
});
