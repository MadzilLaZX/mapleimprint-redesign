import { test } from "node:test";
import assert from "node:assert/strict";
import { getHomepageFeaturedProducts } from "./homepageFeatured.ts";
import { isKnownUnreliableImageHost } from "./shopQuery.ts";

// Phase 4 (2026-12-22): the owner explicitly chose an apparel-first homepage order over the prior
// reliable-image-first ordering, accepting a collection card (never an individual placeholder)
// wherever apparel has no genuine per-product photo yet. The curated order itself is fixed and
// must never be reshuffled by image reliability.
//
// UPDATED (2026-12-23): comparing by categorySlug/subcategorySlug rather than by label/name text --
// since S&S was removed from KNOWN_UNRELIABLE_IMAGE_HOSTS (see shopQuery.ts), the T-Shirts,
// Hoodies, Polos and Workwear flagship products (all S&S-sourced) now correctly auto-upgrade from
// collection cards to real product cards, each with its own product name/label text -- the
// category/subcategory identity is the actual invariant this test cares about, not which kind of
// card currently renders it.
test("getHomepageFeaturedProducts: apparel leads the rail, in the owner's specified category order", () => {
  const items = getHomepageFeaturedProducts();
  assert.ok(items.length > 0, "expected at least one resolved featured item against the real catalogue");

  const slugs = items.map((item) =>
    item.kind === "collection" ? null : `${item.product.categorySlug}/${item.product.subcategorySlug}`,
  );
  const collectionLabels = items.map((item) => (item.kind === "collection" ? item.label : null));
  const expectedLeadOrder = [
    "custom-apparel/t-shirts",
    "custom-apparel/hoodies-sweatshirts",
    "custom-apparel/polos",
    "workwear-uniforms/construction",
  ];
  const actualLeadOrder = items.slice(0, 4).map((item, i) => slugs[i] ?? collectionLabels[i]);
  assert.deepEqual(actualLeadOrder, expectedLeadOrder);
});

test("getHomepageFeaturedProducts: every resolved item has a real, non-null image (never a broken/missing card)", () => {
  const items = getHomepageFeaturedProducts();
  for (const item of items) {
    const image = item.kind === "collection" ? item.image : item.product.image;
    assert.ok(image, `expected a resolved image for ${item.kind === "collection" ? item.label : item.product.id}`);
  }
});

test("getHomepageFeaturedProducts: no product-card item ever uses a known-unreliable image host", () => {
  const items = getHomepageFeaturedProducts();
  for (const item of items) {
    if (item.kind !== "product") continue;
    assert.ok(
      !isKnownUnreliableImageHost(item.product.image),
      `${item.product.id} is a product card but its image is on a known-unreliable host -- should have resolved to a collection card instead`,
    );
  }
});

test("getHomepageFeaturedProducts: a collection card only carries a starting price when a genuinely priced product backs it", () => {
  const items = getHomepageFeaturedProducts();
  for (const item of items) {
    if (item.kind !== "collection") continue;
    if (item.startingPrice !== null) {
      assert.ok(item.priceUnit, `${item.label} has a startingPrice but no priceUnit`);
    } else {
      assert.equal(item.priceUnit, null, `${item.label} has no startingPrice but a non-null priceUnit`);
    }
  }
});

test("getHomepageFeaturedProducts: collection cards link to a real destination that actually matches what the label promises", () => {
  const items = getHomepageFeaturedProducts();
  // Labels broader than a single subcategory (Phase 3, 2026-12-22 -- independent browser
  // inspection found "Hats & Accessories" linking only to caps and "Workwear & Quarter-Zips" only
  // to construction; "Printing & Signage" was renamed to "Business Printing" on 2026-12-23 instead,
  // since Signs & Banners is a genuinely separate category this card never covered) must link to
  // the real category hub page (/products/[category]/page.tsx), not one arbitrary subcategory.
  const categoryScopedLabels = new Set(["Hats & Accessories", "Workwear & Quarter-Zips", "Business Printing"]);
  for (const item of items) {
    if (item.kind !== "collection") continue;
    if (categoryScopedLabels.has(item.label)) {
      assert.match(item.href, /^\/products\/[a-z-]+$/, `${item.label}'s href "${item.href}" should scope to its whole category hub, not one subcategory`);
    } else {
      assert.match(item.href, /^\/products\/[a-z-]+\/[a-z-]+$/, `${item.label}'s href "${item.href}" doesn't look like a real subcategory page`);
    }
  }
});
