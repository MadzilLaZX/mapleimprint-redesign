// Shared shop URL/query-state helpers — used by the server page (filtering/sorting/pagination),
// the filter/sort Links, and the pagination Links, so the query-string shape only lives in one
// place. Every control here is a real crawlable <Link>, not a client onClick handler, so
// filter/sort/page state lives in the URL (bookmarkable, back/forward-safe, indexable).

import type { ShopProduct } from "@/lib/shopProducts";
import type { ProductPriceStatus } from "@/lib/studio/pricing";

export const SHOP_PAGE_SIZE = 24;

export type ShopSort = "featured" | "price-asc" | "price-desc";

export const SHOP_SORTS: { value: ShopSort; label: string }[] = [
  { value: "featured", label: "Featured" },
  { value: "price-asc", label: "Price: low to high" },
  { value: "price-desc", label: "Price: high to low" },
];

export type ShopSearchParams = {
  category?: string;
  subcategory?: string;
  sort?: string;
  q?: string;
  page?: string;
};

/** Hosts this application proactively treats as unreliable -- skips the real network request
 *  entirely (shouldShowImageFallback(), productImageFallback.ts) and sorts the product behind
 *  ones with a likely-to-load image (sortByImageReliability() below). Kept intentionally short:
 *  only a host with evidence that a REAL CUSTOMER'S browser, not just this testing environment,
 *  would see the same failure belongs here.
 *
 *  `cdn.ssactivewear.com` REMOVED (2026-12-23) -- re-investigated after the owner noticed the
 *  original evidence (2026-11-17) already recorded "Cloudflare error code 1009" without anyone
 *  connecting what that code specifically means. Checked Cloudflare's own documentation directly:
 *  1009 is documented as EXCLUSIVELY "Access Denied: Country or region banned" -- not hotlinking,
 *  not bot management, not a WAF rule. Re-confirmed live, today: this environment's outbound IP
 *  resolves to Dhaka, Bangladesh (confirmed via ipinfo.io), and the CF-RAY header on a fresh 403
 *  from cdn.ssactivewear.com ends in `-DAC` -- Cloudflare's own airport code for the Dhaka point of
 *  presence that evaluated the block. Every prior "confirmed blocked" test against this host, by
 *  any session, was run from outside North America -- none from an actual Canadian vantage point,
 *  which is what would represent Maple Imprint's real customers. It is very plausible S&S's
 *  Cloudflare configuration permits Canada (a wholesale supplier blocking its own home market would
 *  be strange) while blocking a broader set of other countries. This is a genuine, disclosed
 *  unknown, not a confirmed "safe" verdict -- but continuing to treat it as confirmed-blocked for
 *  EVERY customer, worldwide, based on evidence that may only reflect a geography-specific block,
 *  is the more clearly wrong of the two uncertain choices. The fix: stop pre-judging it. Let the
 *  real customer's own browser attempt the real request every time; the existing onError fallback
 *  (ProductImage.tsx) already degrades gracefully, per-request, for whichever customers it
 *  genuinely fails for -- which is the correct place for this decision to be made, not a blanket
 *  site-wide assumption baked in ahead of time.
 *
 *  `media.sanmarcanada.com` STAYS -- its block has a fundamentally different, geography-
 *  INDEPENDENT signature: a direct, un-referred request returns 200, but the exact same URL
 *  requested with `Referer: https://mapleimprint.ca/` returns 403 -- from the SAME source location
 *  both times. A pure geographic/IP-based block cannot distinguish two requests by their Referer
 *  header alone; only something that actually inspects the Referer can. Re-confirmed live, today:
 *  still reproduces exactly, served by Amazon CloudFront (not Cloudflare at all -- a completely
 *  different vendor and mechanism from S&S's block, confirmed by the response headers), with a
 *  generic "Request blocked" CloudFront page, no country-specific error code anywhere. A real
 *  customer's browser sends the same real Referer header SanMar's CDN is reacting to regardless of
 *  which country that customer is in, so this one single-origin differential test is actually
 *  sufficient evidence here -- unlike S&S, more vantage points would not change this conclusion.
 *
 *  Remove an entry once that supplier's CDN access is actually resolved -- don't leave it here
 *  "just in case." An individual image gets treated as reliable automatically, with no code
 *  change needed here, the moment `resolveHostedImage()` resolves it to a real rehosted override
 *  in `imageManifest.json` (that resolution already happens before `ShopProduct.image` is ever
 *  set -- see `shopProducts.ts`), since this function only ever sees the final, already-resolved
 *  URL. */
const KNOWN_UNRELIABLE_IMAGE_HOSTS = ["media.sanmarcanada.com"];

export function isKnownUnreliableImageHost(url: string | null): boolean {
  if (!url) return false;
  return KNOWN_UNRELIABLE_IMAGE_HOSTS.some((host) => url.includes(host));
}

/** Stable partition (never reorders within either group) used by both /shop's "featured" sort
 *  and the static /products/[category]/[subcategory] listing pages -- one shared implementation
 *  so the two surfaces can't drift into different image-reliability behavior. `getImageUrl`
 *  exists because the two callers' item shapes differ (ShopProduct.image vs a resolved
 *  CatalogueProduct cover image) and neither should have to conform to the other's shape just to
 *  share this. */
export function sortByImageReliability<T>(items: T[], getImageUrl: (item: T) => string | null): T[] {
  return [...items].sort((a, b) => Number(isKnownUnreliableImageHost(getImageUrl(a))) - Number(isKnownUnreliableImageHost(getImageUrl(b))));
}

export function parseSort(value: string | undefined): ShopSort {
  return value === "price-asc" || value === "price-desc" ? value : "featured";
}

/** Keyword match for a product name that's specifically a YOUTH/kids/toddler item -- NOT a
 *  judgment about adult gendered naming ("Men's"/"Women's" products are still adult, and pass this
 *  check fine). Deliberately narrow and name-based, same spirit as resolveProductType()'s own
 *  keyword matchers elsewhere in this codebase -- no separate "age group" field exists on
 *  CatalogueProduct to check instead. */
const YOUTH_NAME_PATTERN = /\b(youth|kids?|toddler|infant)\b/i;

/** Picks the cheapest item by `getPrice`, from among genuinely adult/unisex products first --
 *  found 2026-12-23 that a weaker version of this (only tie-breaking between equally-cheap items)
 *  was insufficient: a homepage Hoodies slot's single cheapest reliable-photo item was "Infant
 *  Fleece Bodysuit," with nothing else tied at its price to break a tie against at all. Youth/kids/
 *  toddler/infant items are now excluded from consideration UP FRONT whenever at least one
 *  genuinely adult/unisex item exists, not just used as a tiebreaker -- falls back to the full,
 *  unfiltered list (picking the plain cheapest) only if literally every candidate is youth-specific,
 *  so a genuinely youth-only subcategory still gets priced rather than coming back empty. */
export function pickCheapestRepresentative<T>(items: T[], getPrice: (item: T) => number, getName: (item: T) => string): T | null {
  if (items.length === 0) return null;
  const adultItems = items.filter((item) => !YOUTH_NAME_PATTERN.test(getName(item)));
  const pool = adultItems.length > 0 ? adultItems : items;
  const minPrice = Math.min(...pool.map(getPrice));
  return pool.find((item) => getPrice(item) === minPrice) ?? null;
}

/** Three-way catalogue ordering: PRICED, then genuine QUOTE_REQUIRED (a permanent business/
 *  architecture decision -- a house quote-only product, or one of the three structurally-
 *  unchartable hats-accessories subcategories -- see resolveProductPriceStatus()'s own header),
 *  then PRICE_PENDING last (a genuine supplier-data gap that may resolve on its own once a fresh
 *  catalogue sync picks up restocked inventory -- never a guess, never fabricated).
 *
 *  Added during the supplier-pricing-recovery audit: before this, both buckets were a single
 *  "quoteRequired" group shown identically as "Quote required," conflating "we've deliberately
 *  chosen not to price this" with "we currently have no cost basis to quote from at all." A
 *  customer/owner could request a quote for a price_pending item and get told there's no cost on
 *  file -- confusing, and avoidable by keeping the two states distinct everywhere they're used.
 *
 *  Generic over any item via a `getStatus` accessor (same pattern as sortByImageReliability's
 *  `getImageUrl` above) so both the live /shop listing (ShopProduct, status precomputed once at
 *  catalogue-build time) and the statically-built /products/[category]/[subcategory] pages
 *  (CatalogueProduct, status computed on demand via resolveProductPriceStatus()) share the exact
 *  same ordering rule instead of drifting into two different implementations. */
export function partitionByPriceStatus<T>(
  items: T[],
  getStatus: (item: T) => ProductPriceStatus,
): { priced: T[]; quoteRequired: T[]; pricePending: T[] } {
  const priced: T[] = [];
  const quoteRequired: T[] = [];
  const pricePending: T[] = [];
  for (const item of items) {
    const status = getStatus(item);
    if (status === "priced") priced.push(item);
    else if (status === "quote_required") quoteRequired.push(item);
    else pricePending.push(item);
  }
  return { priced, quoteRequired, pricePending };
}

/** Priced products first, then quote-required, then price-pending (see partitionByPriceStatus
 *  above); the requested sort is applied only as the secondary key, within the PRICED group.
 *  Used by every /shop listing (category, search, sort, pagination all flow through here) so the
 *  rule holds across the whole surface.
 *
 *  Within "featured" (the default -- what a customer sees with no sort/search applied, including
 *  the very first page load of any category) specifically: products with a likely-to-load image
 *  come before ones from a known-unreliable host (see isKnownUnreliableImageHost() above) --
 *  Array.prototype.sort's guaranteed stability means this never reorders within either group, it
 *  only interleaves the two groups so the first screenful isn't all placeholders purely because
 *  of catalogue import order. A customer explicitly sorting by price gets exactly that order --
 *  this reordering is deliberately NOT applied there, since overriding an explicit price sort
 *  with an image-reliability tiebreaker would defeat the point of asking for it. */
export function sortProducts(products: ShopProduct[], sort: ShopSort): ShopProduct[] {
  const { priced, quoteRequired, pricePending } = partitionByPriceStatus(products, (p) => p.priceStatus);
  let sortedPriced: ShopProduct[];
  if (sort === "featured") {
    sortedPriced = sortByImageReliability(priced, (p) => p.image);
  } else {
    const direction = sort === "price-asc" ? 1 : -1;
    sortedPriced = [...priced].sort((a, b) => (a.startingPrice! - b.startingPrice!) * direction);
  }
  return [...sortedPriced, ...quoteRequired, ...pricePending];
}

export function searchProducts(products: ShopProduct[], query: string): ShopProduct[] {
  const q = query.trim().toLowerCase();
  if (!q) return products;
  return products.filter((p) => p.name.toLowerCase().includes(q));
}

/** Builds a shop URL from the current params with the given overrides applied. Passing `undefined`
 *  for a key removes it. Changing category, subcategory, sort or q always resets page to 1 —
 *  a stale page number from a different filter set would either 404 or silently show page 1's
 *  worth of a completely different list, neither of which is what the user asked for. */
export function buildShopUrl(current: ShopSearchParams, overrides: Partial<ShopSearchParams>): string {
  const next: ShopSearchParams = { ...current, ...overrides };
  const resettingKeys: (keyof ShopSearchParams)[] = ["category", "subcategory", "sort", "q"];
  if (resettingKeys.some((k) => k in overrides)) {
    next.page = undefined;
  }
  const params = new URLSearchParams();
  if (next.category) params.set("category", next.category);
  if (next.subcategory) params.set("subcategory", next.subcategory);
  if (next.sort && next.sort !== "featured") params.set("sort", next.sort);
  if (next.q) params.set("q", next.q);
  if (next.page && next.page !== "1") params.set("page", next.page);
  const qs = params.toString();
  return qs ? `/shop?${qs}` : "/shop";
}
