import { test } from "node:test";
import assert from "node:assert/strict";
import { CatalogueVariantInventoryProvider, type InventoryProvider } from "./inventoryProvider.ts";
import { getProduct, type CatalogueProduct } from "@/lib/products";

// MAPLE IMPRINT | INVENTORY SAFETY BEFORE LAUNCH -- unit coverage for the one concrete,
// confirmed-fixable gap this round found: priceCartItem.ts accepted colourName/sizeBreakdown from
// the client with zero server-side validation against the real catalogue. This provider is
// deliberately NOT a live-stock check (see its own file header for exactly why that isn't possible
// today, without any DATABASE_URL/supplier credential in this environment) -- it's the honest
// subset of "inventory safety" this codebase's existing data actually supports: rejecting a
// requested colour/size combination that was never a real, imported supplier SKU, and rejecting an
// internally-inconsistent quantity/sizeBreakdown. Real catalogue products (not hand-built fixtures)
// are used wherever the test is about real data; a minimal synthetic fixture is used only for
// pure arithmetic edge cases, confirmed representative by a one-off audit of every real
// variant-tracked product (1,769 of them): colours.length>0 and sizes.length>0 always accompany a
// non-empty variants list, and every variants[] pair is always a subset of colours x sizes.

const provider: InventoryProvider = new CatalogueVariantInventoryProvider();

const REAL_APPAREL_SLUG = { categorySlug: "custom-apparel", subcategorySlug: "t-shirts", slug: "allpro-men-s-pro-lock-performance-t-shirt" };

function realApparelProduct(): CatalogueProduct {
  const product = getProduct(REAL_APPAREL_SLUG.categorySlug, REAL_APPAREL_SLUG.subcategorySlug, REAL_APPAREL_SLUG.slug);
  assert.ok(product, "fixture assumption: this real catalogue product must still exist");
  return product!;
}

function syntheticVariantProduct(overrides: Partial<CatalogueProduct> = {}): CatalogueProduct {
  return {
    slug: "fixture",
    name: "Fixture Tee",
    brandName: "Fixture",
    categorySlug: "custom-apparel",
    subcategorySlug: "t-shirts",
    description: "",
    images: [],
    colours: ["Black", "White"],
    sizes: ["S", "M", "L"],
    variants: [
      { colourName: "Black", size: "S" },
      { colourName: "Black", size: "M" },
      { colourName: "Black", size: "L" },
      { colourName: "White", size: "S" },
      { colourName: "White", size: "M" },
      // White/L deliberately omitted -- a real, specific "this combination was never a real SKU"
      // case, not a catch-all "colour missing" or "size missing" case.
      { colourName: "White", size: "S" },
    ],
    priceTiers: null,
    startingPrice: 10,
    printRuleVersion: "test",
    ...overrides,
  } as CatalogueProduct;
}

// --- 1. AVAILABLE VARIANT ---

test("AVAILABLE VARIANT: a real colour+size combination that exists in the real catalogue is available", async () => {
  const result = await provider.checkAvailability({
    product: realApparelProduct(),
    colourName: "Carolina Blue",
    sizeBreakdown: [{ size: "M", qty: 10 }],
    quantity: 10,
  });
  assert.equal(result.available, true);
});

// --- 2. INSUFFICIENT QUANTITY (the only checkable proxy without a real stock count -- see the
//     provider's own file header: products.json carries no per-variant quantity field at all) ---

test("INSUFFICIENT QUANTITY (proxy): sizeBreakdown summing to less than the stated quantity is rejected", async () => {
  const result = await provider.checkAvailability({
    product: syntheticVariantProduct(),
    colourName: "Black",
    sizeBreakdown: [{ size: "M", qty: 5 }],
    quantity: 10, // claims 10 units but the breakdown only accounts for 5
  });
  assert.equal(result.available, false);
  if (!result.available) assert.match(result.reason, /doesn't match its size breakdown/i);
});

test("INSUFFICIENT QUANTITY (proxy): a zero or negative per-size quantity is rejected, not silently treated as a valid line", async () => {
  for (const qty of [0, -3]) {
    const result = await provider.checkAvailability({
      product: syntheticVariantProduct(),
      colourName: "Black",
      sizeBreakdown: [{ size: "M", qty }],
      quantity: qty,
    });
    assert.equal(result.available, false, `qty ${qty} should be rejected`);
  }
});

// --- 3. UNAVAILABLE VARIANT ---

test("UNAVAILABLE VARIANT: a colour that doesn't exist for this product is rejected", async () => {
  const result = await provider.checkAvailability({
    product: syntheticVariantProduct(),
    colourName: "Infrared",
    sizeBreakdown: [{ size: "M", qty: 1 }],
    quantity: 1,
  });
  assert.equal(result.available, false);
  if (!result.available) assert.match(result.reason, /isn't currently available/i);
});

test("UNAVAILABLE VARIANT: a size that doesn't exist for this product is rejected", async () => {
  const result = await provider.checkAvailability({
    product: syntheticVariantProduct(),
    colourName: "Black",
    sizeBreakdown: [{ size: "5XL", qty: 1 }],
    quantity: 1,
  });
  assert.equal(result.available, false);
  if (!result.available) assert.match(result.reason, /isn't a real size/i);
});

test("UNAVAILABLE VARIANT: a colour and size that each individually exist, but never as a paired SKU, is rejected", async () => {
  // White/L: both "White" and "L" are real on their own, but this exact pair was never imported.
  const result = await provider.checkAvailability({
    product: syntheticVariantProduct(),
    colourName: "White",
    sizeBreakdown: [{ size: "L", qty: 1 }],
    quantity: 1,
  });
  assert.equal(result.available, false);
  if (!result.available) assert.match(result.reason, /isn't currently available in/i);
});

// --- 4. MISSING INVENTORY (information) ---

test("MISSING INVENTORY: no colour selected at all for a product that has real colour variants is rejected, never defaulted", async () => {
  const result = await provider.checkAvailability({
    product: syntheticVariantProduct(),
    colourName: null,
    sizeBreakdown: [{ size: "M", qty: 1 }],
    quantity: 1,
  });
  assert.equal(result.available, false);
  if (!result.available) assert.match(result.reason, /choose a colour/i);
});

test("MISSING INVENTORY: no size breakdown at all for a product that has real size variants is rejected, never defaulted", async () => {
  const result = await provider.checkAvailability({
    product: syntheticVariantProduct(),
    colourName: "Black",
    sizeBreakdown: null,
    quantity: 1,
  });
  assert.equal(result.available, false);
  if (!result.available) assert.match(result.reason, /choose a size/i);
});

// --- 5. STALE INVENTORY (no caching -- every call re-reads whatever product object it's given,
//     proving a changed catalogue is picked up immediately rather than an old answer being reused) ---

test("STALE INVENTORY: the SAME cart selection is re-evaluated fresh against updated catalogue data, never reusing a prior answer", async () => {
  const beforeUpdate = syntheticVariantProduct(); // White/L absent
  const firstCheck = await provider.checkAvailability({
    product: beforeUpdate,
    colourName: "White",
    sizeBreakdown: [{ size: "L", qty: 1 }],
    quantity: 1,
  });
  assert.equal(firstCheck.available, false, "White/L should not exist yet");

  // Simulates a catalogue re-export that added the previously-missing White/L combination --
  // a brand-new product object (as a fresh getProduct() call on an updated catalogue would
  // return), not a mutation of the one just checked.
  const afterUpdate = syntheticVariantProduct({
    variants: [...beforeUpdate.variants, { colourName: "White", size: "L" }],
  });
  const secondCheck = await provider.checkAvailability({
    product: afterUpdate,
    colourName: "White",
    sizeBreakdown: [{ size: "L", qty: 1 }],
    quantity: 1,
  });
  assert.equal(secondCheck.available, true, "the same provider instance must reflect the updated data, not cache the earlier rejection");
});

// --- 6. CONCURRENT CHECKOUT ATTEMPTS (this layer's own concern: the pure validation itself has no
//     shared mutable state, so concurrent calls for the same item never interfere with each other.
//     Payment-level exactly-once concurrency is a SEPARATE, already-tested layer --
//     checkoutAttemptState.test.ts -- intentionally not duplicated here.) ---

test("CONCURRENT CHECKOUT ATTEMPTS: many simultaneous checks of the same selection all resolve identically -- no shared state to race on", async () => {
  const product = syntheticVariantProduct();
  const results = await Promise.all(
    Array.from({ length: 25 }, () =>
      provider.checkAvailability({ product, colourName: "Black", sizeBreakdown: [{ size: "M", qty: 2 }], quantity: 2 }),
    ),
  );
  assert.ok(results.every((r) => r.available === true));
});

// --- 7. INVENTORY CHANGES BEFORE PAYMENT (quote-time vs pay-time against the SAME cart item) ---

test("INVENTORY CHANGES BEFORE PAYMENT: a combination valid at quote time is rejected at pay time once the catalogue no longer carries it", async () => {
  const atQuoteTime = syntheticVariantProduct(); // Black/M is valid
  const quoteResult = await provider.checkAvailability({
    product: atQuoteTime,
    colourName: "Black",
    sizeBreakdown: [{ size: "M", qty: 3 }],
    quantity: 3,
  });
  assert.equal(quoteResult.available, true);

  // Between quote and pay, a re-export drops Black/M (e.g. the SKU was discontinued) -- /api/
  // checkout/pay calls priceCartItem again from scratch, resolving the product fresh via
  // getProduct(), so this is exactly what that second, authoritative call would see.
  const atPayTime = syntheticVariantProduct({
    variants: atQuoteTime.variants.filter((v) => !(v.colourName === "Black" && v.size === "M")),
  });
  const payResult = await provider.checkAvailability({
    product: atPayTime,
    colourName: "Black",
    sizeBreakdown: [{ size: "M", qty: 3 }],
    quantity: 3,
  });
  assert.equal(payResult.available, false, "the pay-time check must use current data, never the quote-time answer");
});

// --- 9. HOUSE-MADE PRODUCTS (never subject to supplier variant rules -- see file header) ---

test("HOUSE-MADE PRODUCTS: a product with no supplier-tracked variants is always available, regardless of what colour/size garbage is sent", async () => {
  const houseProduct = syntheticVariantProduct({ colours: [], sizes: [], variants: [] });
  const result = await provider.checkAvailability({
    product: houseProduct,
    colourName: "Anything",
    sizeBreakdown: [{ size: "Not a real size", qty: 999 }],
    quantity: 1, // deliberately inconsistent with the breakdown too -- still irrelevant for houseware
  });
  assert.equal(result.available, true);
});

test("HOUSE-MADE PRODUCTS: a real house product (business cards) resolved from the actual catalogue has no variants to validate", async () => {
  const product = getProduct("business-printing", "business-cards", "business-cards");
  assert.ok(product);
  assert.equal(product!.variants.length, 0);
  const result = await provider.checkAvailability({ product: product!, colourName: null, sizeBreakdown: null, quantity: 100 });
  assert.equal(result.available, true);
});

// --- 10. QUOTE-ONLY PRODUCTS (unaffected -- these are rejected earlier, in priceCartItem.ts's own
//     blankUnitPrice()===null branch, before this provider is ever consulted; confirmed here only
//     that the provider itself would never be the thing blocking them if it WERE reached) ---

test("QUOTE-ONLY PRODUCTS: a real quote-only house product also has no variants to validate", async () => {
  const product = getProduct("stickers-labels", "sheets", "product-labels-sheets");
  assert.ok(product);
  assert.equal(product!.houseProductKind, "quote-only");
  assert.equal(product!.variants.length, 0);
  const result = await provider.checkAvailability({ product: product!, colourName: null, sizeBreakdown: null, quantity: 1 });
  assert.equal(result.available, true);
});
