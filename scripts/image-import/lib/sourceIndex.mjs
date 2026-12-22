// Builds a lookup of "supplier image filename stem" -> every catalogue entry that currently
// references that exact (blocked-CDN) image, from the RAW generated catalogue -- not from
// products.ts's CatalogueProduct.images, which already runs every url through
// resolveHostedImage() and would hide the original supplier URL the moment an entry is resolved.
//
// WHY MATCH BY FILENAME STEM, NOT A REPARSED STYLE/COLOUR CODE: SanMar and S&S each have their own
// internal naming convention (confirmed different from each other -- see
// docs/incident-and-backup-automation-2026-12-22.md's sibling investigation), and reverse-
// engineering either one well enough to reconstruct a filename from style+colour would be fragile
// and supplier-specific. The filename itself is already the unique key both suppliers' own feeds
// use for a given SKU+colour+view -- our generated catalogue was imported FROM those same feeds,
// so an authorized bulk archive from either supplier should contain files whose names line up
// with the filenames already embedded in our own data, with zero guessing required.
import path from "node:path";
import { isKnownUnreliableImageHost } from "../../../src/lib/shopQuery.ts";
import rawProducts from "../../../src/lib/generated/products.json" with { type: "json" };

/** @returns {Map<string, { sourceUrl: string, productSlug: string, productName: string, colourName: string | null }[]>} */
export function buildSourceIndex() {
  const index = new Map();
  for (const p of rawProducts) {
    for (const img of p.images ?? []) {
      if (!isKnownUnreliableImageHost(img.url)) continue;
      const stem = path.basename(img.url).replace(/\.[a-z0-9]+$/i, "").toLowerCase();
      const entry = { sourceUrl: img.url, productSlug: p.slug, productName: p.name, colourName: img.colourName ?? null };
      const existing = index.get(stem);
      if (existing) existing.push(entry);
      else index.set(stem, [entry]);
    }
  }
  return index;
}

export function stemOf(filename) {
  return path.basename(filename).replace(/\.[a-z0-9]+$/i, "").toLowerCase();
}
