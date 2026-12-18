// P7 of the 2026-12-18 website-wide functionality audit: every active catalogue product must
// have an intentional, functional purchasing journey. This is a permanent regression guard, not
// a one-off script -- it exists specifically to catch the bug it was written to diagnose: a
// future Joto (or any other supplier) import that adds a new sublimation/full-colour-print bundle
// product without also flagging it bundleDesignableAsMugWrap, which would silently leave it with
// only "Add to Cart" + "Request a quote" and no Customize path, exactly as
// sublimation-mug-15oz-white-case-36 and 33 others originally did.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PRODUCTS, type CatalogueProduct } from "./products.ts";

/** True exactly when ProductCustomizer.tsx would render BundleConfigurator for this product
 *  (bundlePricing set, and no houseProductKind already routes it to a dedicated configurator with
 *  its own Studio/Customize path). Mirrors ProductCustomizer.tsx's own branch order; kept in sync
 *  deliberately rather than imported, since that file is React/client-only and this test must stay
 *  framework-free to run under plain node:test. */
function routesToBundleConfigurator(p: CatalogueProduct): boolean {
  const kind = p.houseProductKind;
  const hasDedicatedConfigurator =
    kind === "business-card" ||
    kind === "flyer" ||
    kind === "postcard" ||
    kind === "banner" ||
    kind === "sticker" ||
    kind === "label" ||
    kind === "poster" ||
    kind?.startsWith("drinkware-") ||
    kind?.startsWith("promo-") ||
    kind === "sign-yard" ||
    kind === "sign-rigid" ||
    kind === "sign-window-cling" ||
    kind === "packaging-product-box" ||
    kind === "packaging-mailer-box" ||
    kind === "packaging-tissue-paper" ||
    kind === "packaging-tape" ||
    kind === "price-list" ||
    kind === "quote-only";
  return !hasDedicatedConfigurator && !!p.bundlePricing && p.bundlePricing.length > 0;
}

/** Signal that a bundle product is a genuine cylindrical sublimation-WRAP vessel -- the one
 *  specific print geometry BundleConfigurator already knows how to route to Studio via
 *  bundleDesignableAsMugWrap (reusing the exact "mug-wrap" print area every drinkware-* kind
 *  already uses). Deliberately scoped to drinkware's mug/tumbler/bottle/glassware subcategories
 *  only -- NOT every product whose name contains "sublimation": a flat sublimation item (coaster,
 *  kitchen towel, MDF plaque) is a genuinely different, flat print geometry with no verified
 *  print-area spec anywhere in this app yet, and forcing it through "mug-wrap" would misrepresent
 *  the real production process. Those, like laser engraving, fall back to the test below's
 *  documented, reviewed "known gap" bucket (Add to Cart + Request a Quote, same as P2's own
 *  fallback for "no reliable online editor yet") rather than this one. */
function looksSublimationWrapVessel(p: CatalogueProduct): boolean {
  if (p.categorySlug !== "drinkware") return false;
  if (!["mugs", "tumblers", "bottles", "glassware"].includes(p.subcategorySlug)) return false;
  const text = `${p.name} ${p.description}`;
  return /sublimation/i.test(text) && !/engrav/i.test(p.name);
}

const active = PRODUCTS.filter((p) => p.status !== "draft");

test("CATALOGUE AUDIT: total active product count is sane (catches a catastrophic import failure)", () => {
  assert.ok(active.length > 1000, `expected well over 1000 active products, got ${active.length}`);
});

test("CATALOGUE AUDIT: every active product resolves to a real purchasing journey (Customize, blank, quote, price-list, or flagged bundle-customize)", () => {
  const broken: CatalogueProduct[] = [];
  for (const p of active) {
    const hasCustomize = !!p.houseProductKind || p.priceTiers !== null || !!p.bundlePricing?.length || p.startingPrice === null;
    if (!hasCustomize) broken.push(p);
  }
  assert.deepEqual(
    broken.map((p) => p.slug),
    [],
    `products with no recognizable purchasing journey at all: ${broken.map((p) => p.slug).join(", ")}`,
  );
});

test("CATALOGUE AUDIT: no sublimation-wrap drinkware bundle product is missing a Customize path (the sublimation-mug-15oz-white-case-36 bug, catalogue-wide)", () => {
  const gaps = active.filter((p) => routesToBundleConfigurator(p) && looksSublimationWrapVessel(p) && !p.bundleDesignableAsMugWrap);
  assert.deepEqual(
    gaps.map((p) => p.slug),
    [],
    `sublimation-wrap drinkware bundle products missing bundleDesignableAsMugWrap: ${gaps.map((p) => p.slug).join(", ")}. ` +
      `Set bundleDesignableAsMugWrap: true on each if it's a genuine cylindrical wrap-print vessel, or confirm ` +
      `it needs a different print area and exclude it from looksSublimationWrapVessel above with a comment.`,
  );
});

test("CATALOGUE AUDIT: bundleDesignableAsMugWrap is never set on a product that isn't actually a bundle product", () => {
  const misflagged = active.filter((p) => p.bundleDesignableAsMugWrap && !(p.bundlePricing && p.bundlePricing.length > 0));
  assert.deepEqual(
    misflagged.map((p) => p.slug),
    [],
    `bundleDesignableAsMugWrap set without bundlePricing: ${misflagged.map((p) => p.slug).join(", ")}`,
  );
});

test("CATALOGUE AUDIT: snapshot of the known, intentionally-unaddressed gap (laser engraving + flat-panel sublimation) hasn't silently grown", () => {
  // Not a failure by itself -- documents the current, reviewed size of the deliberately-excluded
  // set (P2's "Request Customization / Request a Quote" fallback) so a large, unreviewed jump
  // (e.g. a bulk import of 200 new engraving SKUs) gets caught here rather than passing silently.
  const stillGap = active.filter((p) => routesToBundleConfigurator(p) && !p.bundleDesignableAsMugWrap);
  assert.ok(
    stillGap.length <= 30,
    `expected at most ~27 known, reviewed engraving/flat-panel bundle products without a Customize path, found ${stillGap.length}: ${stillGap.map((p) => p.slug).join(", ")}. If this grew from real new products, review each the same way sublimation-mug-15oz-white-case-36 was reviewed (2026-12-18) before raising this ceiling.`,
  );
});
