#!/usr/bin/env node
// Reusable catalogue coverage check -- pure data validation, no browser, no network calls.
// Loads the REAL combined product list (src/lib/products.ts: supplier-sourced + house products)
// the same way the live site does, and checks every product for the kinds of defects a one-time
// manual crawl can't scale to catching across 1700+ products.
//
// Usage:
//   node --import ./scripts/register-test-alias-loader.mjs scripts/check-catalog-coverage.mjs
//
// Deliberately does NOT re-crawl every product's live page (2000+ pages -- too slow to be a
// routine check, and src/lib/products.ts IS the data those pages render from, so a structural
// check here catches the same class of defect without a browser). For the "does a working Studio
// route actually exist" question specifically, this cross-checks against
// decorationProfileFor()/blankUnitPrice() -- the exact functions ProductDetail.tsx itself calls to
// decide what to render -- rather than re-deriving that logic separately.

import { PRODUCTS } from "../src/lib/products.ts";
import { decorationProfileFor } from "../src/lib/studio/productDecorationProfile.ts";
import { blankUnitPrice, calculateCustomizePrice } from "../src/lib/studio/pricing.ts";

const findings = [];

function record(severity, slug, message) {
  findings.push({ severity, slug, message });
}

console.log(`Checking ${PRODUCTS.length} catalogue products (supplier + house)...\n`);

const seenSlugs = new Map();

for (const p of PRODUCTS) {
  const key = `${p.categorySlug}/${p.subcategorySlug}/${p.slug}`;

  // Duplicate slug under the same category/subcategory would make one product's route
  // unreachable (getProduct does a straight array lookup, first match wins silently).
  if (seenSlugs.has(key)) {
    record("ERROR", key, `Duplicate product route -- same category/subcategory/slug also used by an earlier entry (${seenSlugs.get(key)}). The later one is unreachable.`);
  } else {
    seenSlugs.set(key, p.name);
  }

  if (!p.categorySlug || !p.subcategorySlug || !p.slug) {
    record("ERROR", key, "Missing categorySlug/subcategorySlug/slug -- this product's own route cannot be constructed.");
    continue;
  }
  if (!p.name || !p.name.trim()) {
    record("ERROR", key, "Missing product name.");
  }
  if (!Array.isArray(p.images) || p.images.length === 0) {
    record("WARN", key, "No images at all -- will always show the 'Image coming soon' placeholder.");
  }
  if (p.status === "draft") continue; // Drafts are deliberately unreachable/unlisted -- not a defect.

  // NOTE on pricing: blankUnitPrice()/calculateCustomizePrice() returning null for a given product
  // is NOT a defect by itself -- confirmed by checking the real rendered page for a product with
  // null priceTiers (e.g. a supplier item never added to the print-cost chart): ProductCustomizer
  // already shows an honest "This product isn't on our standard print-cost chart yet, so pricing
  // is confirmed in a quote rather than shown here" message with a working "Request a quote"
  // button -- a deliberate, graceful fallback, not a dead end. An earlier version of this script
  // flagged every such product as broken; that was this script's own false positive, not a real
  // site defect, and has been removed. Only call out a REAL exception from these functions below.
  try {
    blankUnitPrice(p);
    calculateCustomizePrice(p, 1, 1);
  } catch (err) {
    record("ERROR", key, `Pricing function threw instead of returning null/a value: ${err.message}`);
  }

  // Customization entry-point reachability -- a product that LOOKS customizable (has colours/
  // sizes like an apparel item) but maps to a decoration family with zero defined locations would
  // show "Customize" yet have nothing to actually place on.
  if (p.colours?.length > 0 || p.sizes?.length > 0) {
    try {
      const { locations } = decorationProfileFor(p.categorySlug, p.subcategorySlug, false);
      if (!locations || locations.length === 0) {
        record("WARN", key, `decorationProfileFor() returned zero print locations for this category/subcategory -- Studio would have nothing to offer.`);
      }
    } catch (err) {
      record("ERROR", key, `decorationProfileFor() threw: ${err.message}`);
    }
  }

  // Variant sanity -- a colour/size listed with zero matching real variant entries would let a
  // customer select a combination priceCartItem.ts can never actually resolve.
  if (Array.isArray(p.variants) && p.variants.length > 0) {
    const variantColours = new Set(p.variants.map((v) => v.colourName));
    for (const c of p.colours ?? []) {
      if (!variantColours.has(c)) {
        record("WARN", key, `Colour "${c}" is listed in product.colours but no variant entry uses it.`);
      }
    }
  }
}

const errors = findings.filter((f) => f.severity === "ERROR");
const warnings = findings.filter((f) => f.severity === "WARN");

for (const f of errors) console.log(`ERROR [${f.slug}] ${f.message}`);
for (const f of warnings) console.log(`WARN  [${f.slug}] ${f.message}`);

console.log(`\n${PRODUCTS.length} products checked. ${errors.length} error(s), ${warnings.length} warning(s).`);
process.exit(errors.length > 0 ? 1 : 0);
