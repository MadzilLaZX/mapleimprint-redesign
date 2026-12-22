import { test } from "node:test";
import assert from "node:assert/strict";
import { getHomepageFeaturedProducts } from "./homepageFeatured.ts";
import { isKnownUnreliableImageHost, pickCheapestRepresentative } from "./shopQuery.ts";
import { SHOP_PRODUCTS } from "./shopProducts.ts";

// Phase 4 (2026-12-22): the owner explicitly chose an apparel-first homepage order over the prior
// reliable-image-first ordering, accepting a collection card (never an individual placeholder)
// wherever apparel has no genuine per-product photo yet. The curated order itself is fixed and
// must never be reshuffled by image reliability.
//
// UPDATED (2026-12-23): comparing by categorySlug (and, for the three subcategory-scoped slots,
// subcategorySlug) rather than by label/name text -- since S&S was removed from
// KNOWN_UNRELIABLE_IMAGE_HOSTS (see shopQuery.ts), the T-Shirts, Hoodies, Polos and Workwear
// flagship products (all S&S-sourced) now correctly auto-upgrade from collection cards to real
// product cards, each with its own product name/label text -- the category identity is the actual
// invariant this test cares about, not which kind of card currently renders it.
//
// Workwear is deliberately checked by categorySlug ONLY (not a fixed subcategory): it's a
// category-scoped slot (Phase 2, 2026-12-23 rework) whose dynamic cheapest-in-scope selection can
// legitimately land on any subcategory within workwear-uniforms as prices/photos change -- pinning
// it to one subcategory would make this test assert a hand-pick the architecture no longer makes.
test("getHomepageFeaturedProducts: apparel leads the rail, in the owner's specified category order", () => {
  const items = getHomepageFeaturedProducts();
  assert.ok(items.length > 0, "expected at least one resolved featured item against the real catalogue");

  const categorySlugs = items.map((item) => (item.kind === "collection" ? null : item.product.categorySlug));
  const subcategorySlugs = items.map((item) => (item.kind === "collection" ? null : item.product.subcategorySlug));
  const collectionLabels = items.map((item) => (item.kind === "collection" ? item.label : null));

  const expectedLeadCategoryOrder = ["custom-apparel", "custom-apparel", "custom-apparel", "workwear-uniforms"];
  const actualLeadCategoryOrder = items.slice(0, 4).map((item, i) => categorySlugs[i] ?? collectionLabels[i]);
  assert.deepEqual(actualLeadCategoryOrder, expectedLeadCategoryOrder);

  assert.deepEqual(subcategorySlugs.slice(0, 3), ["t-shirts", "hoodies-sweatshirts", "polos"]);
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

// REGRESSION (Phase 2, 2026-12-23): the prior hand-picked flagshipProductId for each of these four
// slots was chosen purely for photo quality -- once S&S came off KNOWN_UNRELIABLE_IMAGE_HOSTS, all
// four auto-upgraded at once to their own (sometimes far pricier) product cards: a $108.99 Adidas
// hoodie and a $52.99 Adidas polo, each well above that category's real cheapest purchasable item.
// This asserts the commercial fix directly: whatever product each slot resolves to today, it must
// genuinely BE the cheapest priced, reliable-photo, adult/unisex item in its own scope -- not a
// stale hand-pick that happens to look cheap right now.
//
// UPDATED (2026-12-23, same day -- real ChatGPT-reported variety issue): plain "cheapest in scope"
// produced a crewneck (not a hoodie) for Hoodies and a plain T-shirt (not workwear outerwear) for
// Workwear -- both visually indistinguishable from other cards on the same rail. The implementation
// now narrows to an accurate garment-type pattern before picking cheapest for those two slots (see
// homepageFeatured.ts's own CURATED_SLOTS comments); this test applies the identical pattern so it
// verifies "cheapest ACCURATE item," not a claim the implementation no longer makes.
test("getHomepageFeaturedProducts: T-Shirts/Hoodies/Polos/Workwear resolve to the genuinely cheapest, type-accurate in-scope product, never a pricier hand-pick or a mismatched garment type", () => {
  const scopes: { categorySlug: string; subcategorySlug: string | null; label: string; productTypePattern?: RegExp }[] = [
    { categorySlug: "custom-apparel", subcategorySlug: "t-shirts", label: "T-Shirts" },
    { categorySlug: "custom-apparel", subcategorySlug: "hoodies-sweatshirts", label: "Hoodies & Sweatshirts", productTypePattern: /\bhood(ie|ed)\b/i },
    { categorySlug: "custom-apparel", subcategorySlug: "polos", label: "Polos" },
    { categorySlug: "workwear-uniforms", subcategorySlug: null, label: "Workwear & Quarter-Zips", productTypePattern: /quarter-?zip|\bjacket\b|\bsoft-?shell\b/i },
  ];
  const items = getHomepageFeaturedProducts();

  for (const scope of scopes) {
    const siblings = SHOP_PRODUCTS.filter(
      (p) => p.categorySlug === scope.categorySlug && (scope.subcategorySlug === null || p.subcategorySlug === scope.subcategorySlug),
    );
    const reliablePriced = siblings.filter(
      (p) => p.priceStatus === "priced" && p.startingPrice !== null && p.image && !isKnownUnreliableImageHost(p.image),
    );
    const typeAccurate = scope.productTypePattern ? reliablePriced.filter((p) => scope.productTypePattern!.test(p.name)) : reliablePriced;
    const pool = typeAccurate.length > 0 ? typeAccurate : reliablePriced;
    // Same youth-exclusion rule the implementation itself applies (pickCheapestRepresentative) --
    // an infant/toddler item being nominally cheapest shouldn't make this test expect one either.
    const expectedFlagship = pickCheapestRepresentative(pool, (p) => p.startingPrice!, (p) => p.name);
    const expectedMinPrice = expectedFlagship?.startingPrice;

    const resolved = items.find((item) =>
      item.kind === "product"
        ? item.product.categorySlug === scope.categorySlug && (scope.subcategorySlug === null || item.product.subcategorySlug === scope.subcategorySlug)
        : item.label === scope.label,
    );
    assert.ok(resolved, `expected a resolved homepage item for ${scope.label}`);
    assert.equal(resolved!.kind, "product", `expected ${scope.label} to auto-upgrade to a product card given reliable-photo candidates exist`);
    if (resolved!.kind === "product") {
      assert.equal(resolved!.product.startingPrice, expectedMinPrice, `${scope.label} should show its genuinely cheapest type-accurate in-scope product`);
      if (scope.productTypePattern) {
        assert.match(resolved!.product.name, scope.productTypePattern, `${scope.label} resolved to "${resolved!.product.name}", which doesn't actually match the promised garment type`);
      }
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
