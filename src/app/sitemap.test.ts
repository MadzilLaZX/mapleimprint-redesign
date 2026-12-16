import { test } from "node:test";
import assert from "node:assert/strict";
import sitemap from "./sitemap.ts";
import { PRODUCTS } from "@/lib/products";

// Added after this round's SEO audit found the sitemap only ever emitted static marketing routes
// + category routes -- zero subcategory or individual product URLs, out of ~1900 products. This
// locks in the fix: every PUBLISHED product gets a URL, no DRAFT house product does.

test("sitemap includes a URL for every published product, and none for draft products", () => {
  const entries = sitemap();
  const urls = new Set(entries.map((e) => e.url));

  const published = PRODUCTS.filter((p) => p.status !== "draft");
  const draft = PRODUCTS.filter((p) => p.status === "draft");
  assert.ok(published.length > 0, "sanity: there must be at least one published product to test against");
  assert.ok(draft.length > 0, "sanity: there must be at least one draft product to test against");

  for (const p of published) {
    const expected = `https://mapleimprint.ca/products/${p.categorySlug}/${p.subcategorySlug}/${p.slug}`;
    assert.ok(urls.has(expected), `missing published product URL: ${expected}`);
  }
  for (const p of draft) {
    const forbidden = `https://mapleimprint.ca/products/${p.categorySlug}/${p.subcategorySlug}/${p.slug}`;
    assert.ok(!urls.has(forbidden), `sitemap must never advertise a draft product URL: ${forbidden}`);
  }
});

test("sitemap includes exactly one URL per distinct published category/subcategory pair, no duplicates", () => {
  const entries = sitemap();
  const subcategoryUrls = entries.map((e) => e.url).filter((u) => u.split("/").filter(Boolean).length === 5); // https: mapleimprint.ca products category subcategory
  const uniquePairs = new Set(
    PRODUCTS.filter((p) => p.status !== "draft").map((p) => `${p.categorySlug}/${p.subcategorySlug}`),
  );
  assert.equal(new Set(subcategoryUrls).size, subcategoryUrls.length, "no duplicate subcategory URLs");
  assert.equal(subcategoryUrls.length, uniquePairs.size);
});

test("every sitemap entry is a well-formed absolute URL under the site's own domain", () => {
  const entries = sitemap();
  for (const entry of entries) {
    assert.ok(entry.url.startsWith("https://mapleimprint.ca"), `unexpected host: ${entry.url}`);
    assert.doesNotMatch(entry.url, /\s/, `URL must not contain whitespace: ${entry.url}`);
  }
});
