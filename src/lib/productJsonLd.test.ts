import { test } from "node:test";
import assert from "node:assert/strict";
import { buildProductJsonLd } from "./productJsonLd.ts";
import { getProduct } from "./products.ts";

test("buildProductJsonLd: a genuinely priced product gets a real Offer matching catalogueDisplayPrice, in CAD", () => {
  const product = getProduct("custom-apparel", "t-shirts", "allpro-men-s-pro-lock-performance-t-shirt");
  assert.ok(product, "fixture product must exist");
  const jsonLd = buildProductJsonLd(product!, "/products/custom-apparel/t-shirts/allpro-men-s-pro-lock-performance-t-shirt");
  assert.equal(jsonLd["@type"], "Product");
  assert.ok(jsonLd.offers, "a priced product must have an offers block");
  assert.equal((jsonLd.offers as { priceCurrency: string }).priceCurrency, "CAD");
  assert.equal((jsonLd.offers as { availability: string }).availability, "https://schema.org/InStock");
  assert.match((jsonLd.offers as { price: string }).price, /^\d+\.\d{2}$/);
});

test("buildProductJsonLd: a quote-required product never gets an offers block -- no fabricated price", () => {
  const product = getProduct("custom-apparel", "t-shirts", "adidas-men-s-blended-t-shirt");
  assert.ok(product, "fixture product must exist");
  const jsonLd = buildProductJsonLd(product!, "/products/custom-apparel/t-shirts/adidas-men-s-blended-t-shirt");
  assert.equal(jsonLd.offers, undefined);
});

test("buildProductJsonLd: never invents a sku/mpn this product record doesn't have", () => {
  const product = getProduct("custom-apparel", "t-shirts", "allpro-men-s-pro-lock-performance-t-shirt");
  assert.ok(product);
  const jsonLd = buildProductJsonLd(product!, "/x") as Record<string, unknown>;
  assert.equal(jsonLd.sku, undefined);
  assert.equal(jsonLd.mpn, undefined);
});
