import { test } from "node:test";
import assert from "node:assert/strict";
import { PRODUCTS } from "./products.ts";

// REGRESSION (2026-12-23): "Men's Pro-Lock Performance T-Shirt" in Carolina Blue showed 6 gallery
// thumbnails for only 4 unique photos -- the raw generated catalogue genuinely contained duplicate
// image rows (the exact same URL twice) for that product/colour, not a ProductGallery rendering
// bug. Fixed at the single point every CatalogueProduct is constructed (dedupeProductImages(),
// products.ts) so every consumer gets a clean list with no per-consumer special-casing. This test
// asserts the real, full catalogue -- not a synthetic fixture -- since the whole point is to catch
// this class of bug reappearing in a future supplier sync/export, not just prove the dedup
// function works on invented input.
test("FULL CATALOGUE AUDIT: no product has a duplicate image URL in its images array", () => {
  const offenders: Array<{ slug: string; url: string }> = [];
  for (const p of PRODUCTS) {
    const seen = new Set<string>();
    for (const img of p.images) {
      if (seen.has(img.url)) offenders.push({ slug: p.slug, url: img.url });
      seen.add(img.url);
    }
  }
  assert.deepEqual(offenders, [], `found duplicate image URLs: ${JSON.stringify(offenders.slice(0, 5))}`);
});

test("dedup preserves legitimate distinct photos -- two different SKU-color-IDs sharing a colour name both survive", () => {
  const product = PRODUCTS.find((p) => p.slug === "allpro-men-s-pro-lock-performance-t-shirt");
  assert.ok(product, "expected the real reported product to exist in the catalogue");
  const carolinaBlue = product!.images.filter((img) => img.colourName === "Carolina Blue");
  // 4 genuinely distinct URLs (two SKU-color-IDs x front/back) -- not collapsed to fewer just
  // because they share a colour label, and not left at the original buggy 6.
  assert.equal(carolinaBlue.length, 4);
  assert.equal(new Set(carolinaBlue.map((img) => img.url)).size, 4);
});
