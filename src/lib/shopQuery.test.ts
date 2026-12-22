import { test } from "node:test";
import assert from "node:assert/strict";
import { sortProducts, isKnownUnreliableImageHost, sortByImageReliability, partitionByPriceStatus, pickCheapestRepresentative, searchProducts, buildShopUrl } from "./shopQuery.ts";
import type { ShopProduct } from "./shopProducts.ts";
import type { ProductPriceStatus } from "./studio/pricing.ts";

// REGRESSION, found via a real diagnosis of a "the whole Shop grid shows placeholders" report:
// the default "featured" sort previously preserved pure catalogue import order, which happened
// to put every S&S-sourced product (currently confirmed blocked by their own Cloudflare CDN --
// see this file's own isKnownUnreliableImageHost() comment) before any SanMar-sourced one for
// /shop?category=custom-apparel -- the first 24 products (one full page) were 100% S&S, 0%
// SanMar, confirmed by rendering that exact page against a local dev server. Not a code bug in
// the sense of "wrong output" (every individual image attempt and fallback was already correct),
// but a real, fixable presentation problem: a customer's first screenful was guaranteed to be
// all placeholders regardless of how many working photos existed elsewhere in the same category.

function fixtureProduct(overrides: Partial<ShopProduct> = {}): ShopProduct {
  const startingPrice = overrides.startingPrice !== undefined ? overrides.startingPrice : 10;
  // Default priceStatus tracks startingPrice unless the caller explicitly overrides it (needed to
  // construct a price_pending fixture, which is also startingPrice: null but a different status
  // from the default "quote_required" null case).
  const defaultStatus: ProductPriceStatus = startingPrice !== null ? "priced" : "quote_required";
  return {
    id: "test-id",
    name: "Test Product",
    categorySlug: "custom-apparel",
    categoryName: "Custom Apparel",
    subcategorySlug: "t-shirts",
    subcategoryName: "T-Shirts",
    brandName: null,
    image: null,
    defaultColour: null,
    href: "/products/custom-apparel/t-shirts/test",
    startingPrice: 10,
    priceUnit: "unit",
    priceStatus: defaultStatus,
    colours: [],
    sizes: [],
    isBlankPurchasable: true,
    ...overrides,
  };
}

test("INVESTIGATION (2026-11-18): ATC Group apparel is SanMar-sourced, not S&S -- the CATALOGUE mapping is correct, it was never the bug", () => {
  // Raised when ATC-branded products dominated a real /products/custom-apparel/t-shirts page's
  // first screenful and still showed "Image coming soon": verified directly against the real
  // generated catalogue (src/lib/generated/products.json) that EVERY sampled ATC-branded t-shirt
  // (brandName "ATC(tm) EuroSpun(r)", etc.) has its image hosted on media.sanmarcanada.com, NOT
  // cdn.ssactivewear.com -- SanMar distributes multiple brands (ATC, Port & Company, Gildan,
  // L3xxx/S3xxx/Y3xxx style-numbered lines, ...), so "ATC" is a BRAND sold through SanMar, not a
  // separate supplier. The catalogue mapping and rendered URL are confirmed correct.
  //
  // UPDATED (2026-11-22): real browser evidence (next.config.ts's media.sanmarcanada.com comment,
  // docs/production-deployment-checklist.md) confirmed this host ALSO 403s for a real embedded
  // request -- the same class of block as S&S, not a separate open question anymore. SanMar/ATC
  // moved into KNOWN_UNRELIABLE_IMAGE_HOSTS alongside S&S this round; see that list's own comment.
  const sampleAtcSanMarUrls = [
    "https://media.sanmarcanada.com/catalog/product/a/t/atc0822_form_front_athleticgreyblackcamo_022019.jpg",
    "https://media.sanmarcanada.com/catalog/product/a/t/atc8000_form_front_athleticgrey_042015.jpg",
    "https://media.sanmarcanada.com/catalog/product/a/t/atc1000_form-front_aquatic-blue_2024_cil.jpg",
  ];
  for (const url of sampleAtcSanMarUrls) {
    assert.equal(isKnownUnreliableImageHost(url), true, `expected ${url} to be classified as unreliable (SanMar-hosted, confirmed CDN block)`);
  }
});

test("isKnownUnreliableImageHost: true for SanMar/ATC (geography-independent referer block), false for S&S and other hosts", () => {
  // S&S REMOVED from the list 2026-12-23 -- its "confirmed block" evidence (Cloudflare error 1009)
  // turned out to be a country/region-ban signature, gathered entirely from non-Canadian testing
  // environments (see shopQuery.ts's own KNOWN_UNRELIABLE_IMAGE_HOSTS header for the full
  // investigation). A real customer's browser now always gets to attempt this host for itself.
  assert.equal(isKnownUnreliableImageHost("https://cdn.ssactivewear.com/Images/Color/102738_f_fm.jpg"), false);
  assert.equal(isKnownUnreliableImageHost("https://media.sanmarcanada.com/catalog/product/1/0/108085_black.jpg"), true);
  assert.equal(isKnownUnreliableImageHost("/images/subcategory/t-shirts.jpg"), false);
  assert.equal(isKnownUnreliableImageHost("https://example-other-supplier.test/a.jpg"), false);
  assert.equal(isKnownUnreliableImageHost(null), false);
});

test("REGRESSION: 'featured' sort surfaces products with a reliable image before known-unreliable ones, without reordering within either group", () => {
  const reliable1 = fixtureProduct({ id: "reliable-1", image: "https://example-other-supplier.test/a.jpg" });
  const unreliable1 = fixtureProduct({ id: "unreliable-1", image: "https://media.sanmarcanada.com/a.jpg" });
  const unreliable2 = fixtureProduct({ id: "unreliable-2", image: "https://media.sanmarcanada.com/b.jpg" });
  const reliable2 = fixtureProduct({ id: "reliable-2", image: "https://example-other-supplier.test/b.jpg" });
  const noImage = fixtureProduct({ id: "no-image", image: null });

  // Deliberately ordered worst-case: every unreliable-image product appears before every
  // reliable one in catalogue order -- exactly the real-world scenario that was found.
  const input = [unreliable1, unreliable2, reliable1, reliable2, noImage];
  const result = sortProducts(input, "featured");

  // Reliable (+ no-image, which isn't "known unreliable") first, in their original relative
  // order; unreliable ones last, also in their original relative order -- a stable partition,
  // not a full re-sort.
  assert.deepEqual(result.map((p) => p.id), ["reliable-1", "reliable-2", "no-image", "unreliable-1", "unreliable-2"]);
});

test("REGRESSION: price-asc/price-desc sorts are NOT affected by image reliability -- an explicit price sort stays exactly price order", () => {
  const cheapButUnreliable = fixtureProduct({ id: "cheap-unreliable", image: "https://media.sanmarcanada.com/a.jpg", startingPrice: 5 });
  const expensiveButReliable = fixtureProduct({ id: "expensive-reliable", image: "https://example-other-supplier.test/a.jpg", startingPrice: 50 });

  const ascending = sortProducts([expensiveButReliable, cheapButUnreliable], "price-asc");
  assert.deepEqual(ascending.map((p) => p.id), ["cheap-unreliable", "expensive-reliable"]);

  const descending = sortProducts([cheapButUnreliable, expensiveButReliable], "price-desc");
  assert.deepEqual(descending.map((p) => p.id), ["expensive-reliable", "cheap-unreliable"]);
});

test("quote-required (unpriced) products still always come after every priced product, regardless of image reliability", () => {
  const quoteRequired = fixtureProduct({ id: "quote-required", startingPrice: null, image: "https://example-other-supplier.test/a.jpg" });
  const pricedButUnreliableImage = fixtureProduct({ id: "priced-unreliable", startingPrice: 10, image: "https://media.sanmarcanada.com/a.jpg" });

  const result = sortProducts([quoteRequired, pricedButUnreliableImage], "featured");
  assert.deepEqual(result.map((p) => p.id), ["priced-unreliable", "quote-required"]);
});

test("existing searchProducts/buildShopUrl behavior is unchanged", () => {
  assert.deepEqual(searchProducts([fixtureProduct({ id: "a", name: "Red Shirt" })], "red").map((x) => x.id), ["a"]);
  assert.equal(buildShopUrl({}, { category: "custom-apparel" }), "/shop?category=custom-apparel");
});

test("partitionByPriceStatus: three-way split -- priced, quote_required, and price_pending each land in their own bucket", () => {
  const priced = fixtureProduct({ id: "p", startingPrice: 10, priceStatus: "priced" });
  const quoteRequired = fixtureProduct({ id: "q", startingPrice: null, priceStatus: "quote_required" });
  const pricePending = fixtureProduct({ id: "pp", startingPrice: null, priceStatus: "price_pending" });
  const result = partitionByPriceStatus([pricePending, quoteRequired, priced], (x) => x.priceStatus);
  assert.deepEqual(result.priced.map((x) => x.id), ["p"]);
  assert.deepEqual(result.quoteRequired.map((x) => x.id), ["q"]);
  assert.deepEqual(result.pricePending.map((x) => x.id), ["pp"]);
});

test("sortProducts: THE SUPPLIER-PRICING-RECOVERY ORDERING FIX -- priced, then genuine quote_required, then price_pending last, never conflated", () => {
  const pricePending = fixtureProduct({ id: "price-pending", startingPrice: null, priceStatus: "price_pending" });
  const quoteRequired = fixtureProduct({ id: "quote-required", startingPrice: null, priceStatus: "quote_required" });
  const priced = fixtureProduct({ id: "priced", startingPrice: 10, priceStatus: "priced" });

  // Deliberately worst-case input order (price_pending first) -- the real-world ordering bug this
  // guards against is a data gap accidentally sorting ahead of a priced or even a genuinely
  // quote-required product.
  const result = sortProducts([pricePending, quoteRequired, priced], "featured");
  assert.deepEqual(result.map((p) => p.id), ["priced", "quote-required", "price-pending"]);
});

test("sortByImageReliability: works over any shape via its getImageUrl accessor, not just ShopProduct -- used by the static /products/[category]/[subcategory] pages, which have a different item shape (CatalogueProduct)", () => {
  const items = [
    { id: "unreliable", coverUrl: "https://media.sanmarcanada.com/a.jpg" },
    { id: "reliable", coverUrl: "https://example-other-supplier.test/a.jpg" },
    { id: "no-cover", coverUrl: null },
  ];
  const result = sortByImageReliability(items, (item) => item.coverUrl);
  assert.deepEqual(result.map((x) => x.id), ["reliable", "no-cover", "unreliable"]);
});

test("sortByImageReliability: does not mutate the input array", () => {
  const items = [{ id: "a", img: "https://media.sanmarcanada.com/a.jpg" }, { id: "b", img: null }];
  const original = [...items];
  sortByImageReliability(items, (x) => x.img);
  assert.deepEqual(items, original);
});

test("pickCheapestRepresentative: excludes a youth/infant item UP FRONT, not just as a tiebreaker -- found via a real 'Infant Fleece Bodysuit' being the single cheapest reliable-photo Hoodie with nothing tied against it", () => {
  const items = [
    { name: "Infant Fleece Bodysuit", price: 17.99 },
    { name: "Unisex Crewneck Fleece", price: 19.99 },
    { name: "Toddler Pullover Fleece Hoodie", price: 25.99 },
  ];
  const result = pickCheapestRepresentative(items, (x) => x.price, (x) => x.name);
  assert.equal(result?.name, "Unisex Crewneck Fleece");
});

test("pickCheapestRepresentative: still picks the plain cheapest when multiple adult items tie", () => {
  const items = [
    { name: "Men's Polo", price: 11.99 },
    { name: "Women's Polo", price: 11.99 },
    { name: "Youth Polo", price: 9.99 },
  ];
  const result = pickCheapestRepresentative(items, (x) => x.price, (x) => x.name);
  assert.equal(result?.price, 11.99);
});

test("pickCheapestRepresentative: falls back to the youth-only pool if literally nothing adult exists, rather than returning null", () => {
  const items = [{ name: "Toddler Tee", price: 5.99 }];
  const result = pickCheapestRepresentative(items, (x) => x.price, (x) => x.name);
  assert.equal(result?.name, "Toddler Tee");
});

test("pickCheapestRepresentative: null for an empty list", () => {
  assert.equal(pickCheapestRepresentative([], (x) => x, (x) => String(x)), null);
});
