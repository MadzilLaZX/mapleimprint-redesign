#!/usr/bin/env node
// Complete, machine-readable product-photograph inventory across the entire catalogue (every
// category, every supplier) -- Phase 1.1 of the 2026-12-23 master directive.
//
// Usage:
//   node --import ./scripts/register-test-alias-loader.mjs scripts/catalog-image-inventory.mjs
//   node --import ./scripts/register-test-alias-loader.mjs scripts/catalog-image-inventory.mjs --json out.json
//   node --import ./scripts/register-test-alias-loader.mjs scripts/catalog-image-inventory.mjs --csv out.csv
//
// IMPORTANT, HONEST LIMITATION: this is a pure data/catalogue-mapping check, no network calls, no
// browser. "Resolved" below means "the image URL exists and its host is not on
// KNOWN_UNRELIABLE_IMAGE_HOSTS" -- it does NOT mean a live fetch confirmed the bytes actually
// decode in a browser right now. Every known reliability signal this codebase has is the
// blocklist itself (built from real DevTools Network tab evidence per shopQuery.ts's own history),
// so this is the best inference available without literally re-crawling ~2000 live image URLs
// from this environment -- which this script deliberately does not attempt (no outbound network
// calls at all, consistent with "do not scrape restricted websites").
//
// Supplier attribution is inferred, not read from an explicit field (CatalogueProduct carries no
// "supplier" field -- catalogue-engine's export pipeline doesn't pass one through). Inferred from,
// in order: houseProductKind's originating file (house/Joto-produced), then the image host of any
// resolved image, then "UNKNOWN" when no image exists at all to infer a host from.

import { PRODUCTS } from "../src/lib/products.ts";
import { isKnownUnreliableImageHost } from "../src/lib/shopQuery.ts";
import { heroImageFor } from "../src/lib/productVariant.ts";

const HOST_TO_SUPPLIER = {
  "media.sanmarcanada.com": "SanMar Canada",
  "cdn.ssactivewear.com": "S&S Activewear",
};

const HOUSE_KIND_SUPPLIER = {
  "drinkware-mug": "Joto (sublimation)",
  "drinkware-tumbler": "Joto (sublimation)",
  "drinkware-water-bottle": "Joto (sublimation)",
  "drinkware-pint-glass": "Joto (sublimation)",
};

function hostOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

function inferSupplier(p) {
  if (p.houseProductKind && HOUSE_KIND_SUPPLIER[p.houseProductKind]) return HOUSE_KIND_SUPPLIER[p.houseProductKind];
  if (p.engravingTemplateMeta) return "Joto (xTool M1 engraving)";
  if (p.houseProductKind) return "Maple Imprint (house-produced)";
  const firstUrl = p.images[0]?.url;
  if (!firstUrl) return "UNKNOWN (no image host to infer from)";
  const host = hostOf(firstUrl);
  return HOST_TO_SUPPLIER[host] ?? `Other (${host})`;
}

function isStudioReachable(p) {
  if (p.status === "draft") return false;
  if (p.houseProductKind === "quote-only" || p.houseProductKind === "price-list") return false;
  if (p.bundlePricing && p.bundlePricing.length > 0 && !p.bundleDesignableAsMugWrap) return false;
  return true;
}

const rows = [];
let dupImageUrlCount = 0;

for (const p of PRODUCTS) {
  const colourPhotoStatus = {};
  const seenUrlsThisProduct = new Set();
  let duplicatesInThisProduct = 0;

  const coloursToCheck = p.colours.length > 0 ? p.colours : [null];
  for (const colour of coloursToCheck) {
    const img = colour ? heroImageFor(p, colour) : p.images[0] ?? null;
    const url = img?.url ?? null;
    if (url) {
      if (seenUrlsThisProduct.has(url)) duplicatesInThisProduct++;
      seenUrlsThisProduct.add(url);
    }
    const key = colour ?? "(no colour variants)";
    colourPhotoStatus[key] = url ? (isKnownUnreliableImageHost(url) ? "blocked" : "resolved") : "missing";
  }
  dupImageUrlCount += duplicatesInThisProduct;

  const hasFront = p.images.some((i) => i.imageType === "front" || i.imageType === "primary");
  const hasBack = p.images.some((i) => i.imageType === "back");
  const totalImages = p.images.length;

  const primaryImg = p.colours.length > 0 ? heroImageFor(p, p.colours[0]) : p.images[0] ?? null;
  const primaryUrl = primaryImg?.url ?? null;
  const classification = !primaryUrl ? "missing-supplier-url" : isKnownUnreliableImageHost(primaryUrl) ? "supplier-blocked" : "resolved";

  const missingColourCount = Object.values(colourPhotoStatus).filter((s) => s === "missing").length;

  rows.push({
    id: `${p.categorySlug}/${p.subcategorySlug}/${p.slug}`,
    name: p.name,
    brandName: p.brandName,
    supplier: inferSupplier(p),
    categorySlug: p.categorySlug,
    subcategorySlug: p.subcategorySlug,
    colours: p.colours,
    sizes: p.sizes,
    hasFrontPhoto: hasFront,
    hasBackPhoto: hasBack,
    totalImageCount: totalImages,
    primaryImageHost: primaryUrl ? hostOf(primaryUrl) : null,
    classification, // resolved | supplier-blocked | missing-supplier-url
    colourPhotoStatus,
    colourCount: p.colours.length,
    missingColourPhotoCount: missingColourCount,
    hasIncompleteColourPhotography: missingColourCount > 0 && missingColourCount < p.colours.length,
    duplicateImageUrlsWithinProduct: duplicatesInThisProduct,
    studioReachable: isStudioReachable(p),
    status: p.status ?? "published",
    houseProductKind: p.houseProductKind ?? null,
  });
}

// --- Aggregate summary -------------------------------------------------------------------------

const summary = {
  totalProducts: rows.length,
  byCategory: {},
  bySupplier: {},
  overall: { resolved: 0, "supplier-blocked": 0, "missing-supplier-url": 0 },
  studioReachable: rows.filter((r) => r.studioReachable).length,
  studioUnreachable: rows.filter((r) => !r.studioReachable).length,
  draftProducts: rows.filter((r) => r.status === "draft").length,
  incompleteColourPhotography: rows.filter((r) => r.hasIncompleteColourPhotography).length,
  noBackPhoto: rows.filter((r) => !r.hasBackPhoto).length,
  duplicateImageUrlsTotal: dupImageUrlCount,
};

for (const r of rows) {
  summary.overall[r.classification]++;
  summary.byCategory[r.categorySlug] ??= { total: 0, resolved: 0, "supplier-blocked": 0, "missing-supplier-url": 0 };
  summary.byCategory[r.categorySlug].total++;
  summary.byCategory[r.categorySlug][r.classification]++;
  summary.bySupplier[r.supplier] ??= { total: 0, resolved: 0, "supplier-blocked": 0, "missing-supplier-url": 0 };
  summary.bySupplier[r.supplier].total++;
  summary.bySupplier[r.supplier][r.classification]++;
}

// --- Output -------------------------------------------------------------------------------------

const args = process.argv.slice(2);
const jsonIdx = args.indexOf("--json");
const csvIdx = args.indexOf("--csv");

if (jsonIdx !== -1 && args[jsonIdx + 1]) {
  const fs = await import("node:fs");
  fs.writeFileSync(args[jsonIdx + 1], JSON.stringify({ summary, rows }, null, 2));
  console.log(`Wrote full inventory (${rows.length} products) to ${args[jsonIdx + 1]}`);
}

if (csvIdx !== -1 && args[csvIdx + 1]) {
  const fs = await import("node:fs");
  const headers = [
    "id", "name", "brandName", "supplier", "categorySlug", "subcategorySlug", "colourCount",
    "hasFrontPhoto", "hasBackPhoto", "totalImageCount", "primaryImageHost", "classification",
    "missingColourPhotoCount", "hasIncompleteColourPhotography", "duplicateImageUrlsWithinProduct",
    "studioReachable", "status", "houseProductKind",
  ];
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [headers.join(",")];
  for (const r of rows) lines.push(headers.map((h) => esc(r[h])).join(","));
  fs.writeFileSync(args[csvIdx + 1], lines.join("\n"));
  console.log(`Wrote CSV (${rows.length} rows) to ${args[csvIdx + 1]}`);
}

console.log(`\n=== Catalogue image inventory: ${summary.totalProducts} products ===\n`);
console.log("Overall classification:");
console.log(`  resolved (not on known-blocked host list):     ${summary.overall.resolved}`);
console.log(`  supplier-blocked (confirmed CDN restriction):  ${summary.overall["supplier-blocked"]}`);
console.log(`  missing-supplier-url (no image in feed at all): ${summary.overall["missing-supplier-url"]}`);
console.log(`\nStudio-reachable: ${summary.studioReachable}  |  Not Studio-reachable (quote-only/bundle-only/draft): ${summary.studioUnreachable}`);
console.log(`Draft (unpublished) products: ${summary.draftProducts}`);
console.log(`Products missing a back photo: ${summary.noBackPhoto}`);
console.log(`Products with incomplete colour photography (some but not all colours): ${summary.incompleteColourPhotography}`);
console.log(`Duplicate image URLs found within a single product: ${summary.duplicateImageUrlsTotal}`);

console.log("\nBy category:");
for (const [cat, s] of Object.entries(summary.byCategory).sort((a, b) => b[1].total - a[1].total)) {
  console.log(`  ${cat.padEnd(22)} total ${String(s.total).padEnd(5)} resolved ${String(s.resolved).padEnd(5)} blocked ${String(s["supplier-blocked"]).padEnd(5)} missing ${s["missing-supplier-url"]}`);
}

console.log("\nBy inferred supplier:");
for (const [sup, s] of Object.entries(summary.bySupplier).sort((a, b) => b[1].total - a[1].total)) {
  console.log(`  ${sup.padEnd(32)} total ${String(s.total).padEnd(5)} resolved ${String(s.resolved).padEnd(5)} blocked ${String(s["supplier-blocked"]).padEnd(5)} missing ${s["missing-supplier-url"]}`);
}

console.log("\nNote: 'geographically unverified' and 'genuinely decoded' are not distinguishable from this");
console.log("environment without a real browser network fetch against every URL -- 'resolved' above means");
console.log("'not on the known-blocked host list,' corroborated by live-browser counts matching exactly");
console.log("for T-shirts (171/299) in a separate, independent verification. Not re-verified here for");
console.log("every other category to avoid a ~2000-request crawl; see docs/ for that disclosed limitation.");
