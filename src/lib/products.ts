// Typed access to the generated product catalogue (src/lib/generated/products.json), produced by
// catalogue-engine/scripts/export-products-for-frontend.mjs from real, live supplier data. This
// file has no database/network dependency — it's a static import, same pattern as constants.ts
// elsewhere in this app. Re-run the export script and rebuild to pick up catalogue changes.

import rawProducts from "./generated/products.json" with { type: "json" };
import { slugify } from "./slugify";
import { HOUSE_PRODUCTS } from "./houseProducts/catalogue";
import { resolveHostedImage } from "./images/resolveHostedImage";

export interface ProductImage {
  url: string;
  colourName: string | null;
  imageType: string;
}

export interface ProductPriceTier {
  minQty: number;
  maxQty: number | null;
  pricePerUnit: number;
  /** The source price list's own order total at exactly minQty units — set only on
   *  houseProductKind: "price-list" entries (src/lib/houseProducts/printCatalogue.ts). */
  orderTotal?: number;
}

export interface ProductVariantSummary {
  colourName: string;
  size: string;
}

/** One quantity tier exactly as a supplier's product page lists it. For sellUnit "case"/"pack",
 *  bundleCount is the number of cases/packs; for sellUnit "unit" it's the tier's minimum unit
 *  count. perItemCad is null where the supplier page doesn't state a per-item figure (never
 *  derived by dividing — that would introduce rounding the supplier didn't show). */
export interface SupplierBundleTier {
  bundleCount: number;
  totalItems: number;
  perItemCad: number | null;
  totalCad: number;
}

/** Bundle/quantity pricing in CAD, shaped like the supplier's page (cases/packs/units and their
 *  tiers). Used both for the supplier's exact cost (jotoDrinkwareInternalOnly.ts) and for the
 *  retail price derived from it (CatalogueProduct.bundlePricing). Deliberately a separate field
 *  from priceTiers, which is apparel-specific (the product page adds a design/setup fee on top). */
export interface SupplierBundlePricing {
  /** What one price buys: a whole case, a whole pack, or a single unit. */
  sellUnit: "case" | "pack" | "unit";
  itemsPerBundle: number;
  /** Set when this pricing is only confirmed for one option value (e.g. "11oz"). */
  appliesTo?: string;
  tiers: SupplierBundleTier[];
  /** The supplier's struck-through "Regular Price" for one bundle, when a sale price is shown. */
  regularPriceCad?: number;
}

export interface CatalogueProduct {
  slug: string;
  name: string;
  brandName: string;
  categorySlug: string;
  subcategorySlug: string;
  description: string;
  images: ProductImage[];
  colours: string[];
  sizes: string[];
  variants: ProductVariantSummary[];
  priceTiers: ProductPriceTier[] | null;
  startingPrice: number | null;
  printRuleVersion: string;
  /** Draft/published catalogue state. Absent/undefined = "published" — every one of the site's
   *  existing supplier-sourced and house products has no opinion on this field and behaves exactly
   *  as before. Set to "draft" only for newly-added catalogue rows still pending sample approval,
   *  material verification and pricing review — getProductsByCategory/getProductsBySubcategory
   *  below filter these out of every category/subcategory listing (and therefore the shop grid,
   *  which reads through getProductsBySubcategory via src/lib/shopProducts.ts), and the
   *  product-detail route 404s a draft's own URL directly (see that page) so it's unreachable via
   *  any public path. sitemap.ts doesn't enumerate individual products today, so it needs no
   *  change here. */
  status?: "draft" | "published";
  /** Set only for Maple's own house-produced lines — not sourced from SanMar/S&S.
   *  `priceTiers`/`startingPrice` on these are display-only summaries for the shop tile; the
   *  authoritative per-order price always comes from src/lib/houseProducts/pricing/, since real
   *  pricing here is 2-D or variant-keyed, not the 1-D tier list this field shape represents.
   *  Absent/undefined = today's ordinary supplier product, no behavior change anywhere that
   *  doesn't explicitly check this field. The `drinkware-`/`promo-` prefixed values each map to
   *  one DrinkwareKind/PromoKind in their respective pricing module (see
   *  ProductCustomizer.tsx's branch) — kept as flat string literals rather than a nested type to
   *  match this field's existing convention. */
  houseProductKind?:
    | "banner"
    | "business-card"
    | "postcard"
    | "flyer"
    | "sticker"
    | "label"
    | "poster"
    | "drinkware-mug"
    | "drinkware-tumbler"
    | "drinkware-water-bottle"
    | "drinkware-pint-glass"
    | "promo-tote-bag"
    | "promo-pen"
    | "promo-notebook"
    | "promo-keychain"
    | "promo-magnet"
    | "promo-phone-stand"
    | "promo-coaster"
    | "sign-yard"
    | "sign-rigid"
    | "sign-window-cling"
    | "packaging-product-box"
    | "packaging-mailer-box"
    | "packaging-tissue-paper"
    | "packaging-tape"
    | "quote-only"
    | "price-list"
    // Round 4: Wall Arts' "Custom Canvas Prints" — gets a real Studio editor (CanvasPrintConfigurator
    // + a "canvas-face" print location) unlike plain "quote-only" products, which never reach
    // Studio at all. Still requiresQuote: true throughout (canvasPrintCustomization.ts) since no
    // production cost has been confirmed for any configuration.
    | "canvas-print"
    // Round 4 Phase 12: the 28 draft personalized-engraving products in engravingCatalogDraft.ts
    // (every one status: "draft" -- unreachable by any customer today, pending the owner's
    // physical blank measurement/sample approval; see that file's header). Unlike quote-only/
    // canvas-print, these DO carry a real, owner-set flat retail price (startingPrice --
    // "Suggested sell CAD" per the source brief) that already covers the finished personalized
    // item, so once approved they check out normally through EngravingConfigurator + a template-
    // driven personalization form, never a quote handoff.
    | "engraving";
  /** Set alongside houseProductKind: "quote-only" or "canvas-print" — real sourced sizes/materials
   *  to display on the product page even though live per-configuration pricing wasn't reliably
   *  found (see QuoteOnlyConfigurator / CanvasPrintConfigurator). Never invented copy; always the
   *  same real catalogue facts gathered for every other house product, just without a price
   *  attached. */
  quoteOnlyInfo?: { sizes?: string[]; materials?: string[] };
  /** Set only on houseProductKind: "canvas-print" — the two independent choices
   *  CanvasPrintConfigurator shows as separate pickers (depth and frame finish are not the same
   *  choice, unlike quoteOnlyInfo.materials' flat list), sourced from the same real
   *  VistaPrint-researched candidate options as quoteOnlyInfo — never invented. */
  canvasPrintOptions?: { depths: string[]; frames: string[] };
  /** Set only on houseProductKind: "price-list" entries — the client catalogue's product ID
   *  (e.g. "MI-001") and its print specs, shown on the product page by PriceListConfigurator. */
  catalogueId?: string;
  printSpecs?: { sizeLabel: string; size: string; material?: string; printedSides?: string; finish?: string };
  /** Customer (retail) bundle/quantity pricing, markup already applied — set only on
   *  jotoDrinkwareCatalogDraft.ts entries. The supplier cost it was derived from lives in
   *  jotoDrinkwareInternalOnly.ts. Its presence routes the product page to BundleConfigurator and
   *  checkout to the bundle branch of priceCartItem (both via houseProducts/pricing/bundles.ts). */
  bundlePricing?: SupplierBundlePricing[];
  /** Set only on bundlePricing products that are a genuine cylindrical sublimation-wrap vessel
   *  (mug/tumbler/bottle/glass — confirmed by the product's own supplier description, e.g.
   *  "requires a mug wrap ... to print"), never on a flat panel/coaster or a laser-engraved item,
   *  whose real print geometry isn't the same shape and isn't modelled anywhere in this app yet.
   *  Found via a catalogue capability audit: these products had bundlePricing (-> BundleConfigurator,
   *  bundle pricing kept exactly as-is) but, unlike catalogue.ts's drinkware-* houseProductKind
   *  items, no Studio/Customize path at all. This flag turns that path on in BundleConfigurator
   *  without changing which configurator renders or how the product is priced. */
  bundleDesignableAsMugWrap?: boolean;
  /** Round 4 Phase 7: by default, every case/pack bundlePricing entry is sold at an individual-
   *  unit retail price derived from its own data (bundles.ts's retailBundleEntryFor) — customers
   *  no longer have to buy a whole case to get one item. Set this true ONLY for a genuine
   *  non-divisible pack where "1 unit" wouldn't mean anything specific (e.g. a mixed sample pack
   *  of assorted mugs sold as one curated set) — confirmed by a real catalogue audit to currently
   *  apply only to the two "starter pack" mug products, pending the owner's classification of
   *  those as a genuine set vs. an individually-sellable assortment. */
  bundleSoldAsWholeBundleOnly?: boolean;
  /** Selectable options confirmed on the supplier page (colour/size/finish), shown as choices by
   *  BundleConfigurator and validated server-side at checkout. */
  productOptions?: { name: string; values: string[]; note?: string }[];
  /** Per-unit shipping weight in pounds, for Canada Post rate requests. For supplier (SanMar/S&S)
   *  products, populated by export-products-for-frontend.mjs's resolveShippingWeightLb() -- null
   *  until the export script is re-run against the live Supabase project. Migration 008 itself WAS
   *  applied and backfilled 2026-11-11 (confirmed live: SupplierProduct now carries
   *  unitWeightLb/caseWeightLb/etc. for 1773/1773 + 1101/1102 real rows -- see that migration file's
   *  own header) -- this comment previously said otherwise and was stale; the remaining gap is
   *  purely that the frontend export hasn't been regenerated since, not that the data doesn't
   *  exist. Even once regenerated, this is only ever populated when the winning offer's own
   *  supplier confirmed the unit (hasAuthoritativeUnitWeight() in normalizeWeight.ts -- never an
   *  'inferred' value). For house/Joto products, always undefined -- unlike apparel,
   *  these have no supplier API to source a weight from at all (Maple Imprint produces/decorates
   *  them in-house), so a real number here can only come from physically weighing a sample.
   *  Never estimate one from a product's listed dimensions/material; leave it unset (an honest
   *  "unknown") until a real measurement exists, same "don't fabricate a shipping number" rule as
   *  canadaPostShippingProvider.ts. */
  shippingWeightLb?: number | null;
  /** Optional design-template metadata, set only on src/lib/houseProducts/engravingCatalogDraft.ts
   *  entries, carried over from the xTool M1 Developer Catalog's "Design templates" sheet for
   *  whenever the personalization-input UI that sheet describes (character-limited customer text
   *  fields, layout/zone rules, text/stroke minimums) actually gets built. Round 4 Phase 12: now
   *  read by EngravingConfigurator.tsx (via engravingPersonalization.ts's parseCustomerInputs) —
   *  still has zero live effect on any customer today, since every product carrying this field is
   *  status: "draft". Contains no supplier/cost data (that lives only in
   *  engravingInternalOnly.ts, never imported by any customer-facing file — see that file's own
   *  header for how this was verified). */
  engravingTemplateMeta?: {
    templateId: string;
    customerInputs: string;
    layoutType: string;
    zoneInstructions: string;
    textStrokeRule: string;
    templateStatus: string;
  };
  /** Round 6 Phase 8: staff order/production handoff -- the real wholesale-supplier identity
   *  behind this catalogue product, when one genuinely exists. Resolved by
   *  export-products-for-frontend.mjs from the maple-imprint-catalogue Supabase project's
   *  MasterProduct -> SupplierProduct -> SupplierVariantOffer chain (Supplier rows confirmed:
   *  SanMar Canada, S&S Activewear Canada, Condé Systems, Joto Imaging Supplies Canada), the same
   *  join that script already performs for shippingWeightLb above. Undefined/null for every
   *  house-produced/Joto-drinkware line (no wholesale-apparel supplier applies) and, as of this
   *  writing, for every supplier-sourced product too -- the export script's own resolution logic
   *  for this field has not been written/run yet (see docs/ROUND-6-PROGRESS.md's Phase 8 section);
   *  this field exists so priceCartItem.ts and the checkout order-write path have a real,
   *  authoritative, server-side place to read it from the moment that resolution exists, without a
   *  second schema change. Never fabricated: a product with no confirmed supplier match stays
   *  null, same "don't guess" rule as shippingWeightLb. */
  supplierRef?: {
    supplierCode: string;
    supplierName: string;
    supplierProductReference: string | null;
    supplierSku: string | null;
  } | null;
}

// Found 2026-12-23 via a reported gallery bug ("Men's Pro-Lock Performance T-Shirt" in Carolina
// Blue showed 6 thumbnails for only 4 unique photos): the raw generated catalogue genuinely
// contains duplicate image rows for the exact same URL (confirmed directly -- 115024_f_fm.jpg and
// 115024_b_fm.jpg each appear twice, verbatim, for that one product/colour; 12 products across the
// whole catalogue have this, 176 duplicate rows total). The supplier connector's own dedupeImages()
// (SSActivewearConnector.ts) already dedupes by colour at ingestion time, so this duplication
// enters somewhere later in catalogue-engine's own export/merge step -- not something fixable from
// this frontend-only repo without re-running that pipeline against live supplier data. Deduplicated
// here instead, at the single point every CatalogueProduct is constructed, so every consumer
// (ProductGallery's thumbnail strip, heroImageFor, Studio's asset list, Shop/homepage cards) gets a
// clean image list automatically -- no per-consumer special-casing, and legitimate front/back/side/
// detail views (genuinely different URLs) are completely unaffected.
function dedupeProductImages(images: ProductImage[]): ProductImage[] {
  const seen = new Set<string>();
  return images.filter((img) => {
    if (seen.has(img.url)) return false;
    seen.add(img.url);
    return true;
  });
}

// Supplier-sourced images are resolved through resolveHostedImage() here, once, so every existing
// consumer (shop grid, product pages, homepage rail) transparently gets our own hosted copy of an
// image the moment one exists in imageManifest.json — no further changes needed anywhere else.
// A no-op today (manifest is empty): every URL passes through unchanged.
const SUPPLIER_PRODUCTS: CatalogueProduct[] = (rawProducts as CatalogueProduct[]).map((p) => ({
  ...p,
  images: dedupeProductImages(p.images.map((img) => ({ ...img, url: resolveHostedImage(img.url) }))),
}));

// House-produced (Maple's own) products are merged in alongside the supplier-sourced catalogue —
// every existing consumer (getProduct, getProductsBySubcategory, the product-detail page's
// generateStaticParams) picks them up automatically with zero catalogue-engine/supplier-sync
// changes, since CatalogueProduct's shape has no apparel-specific fields baked in.
export const PRODUCTS: CatalogueProduct[] = [...SUPPLIER_PRODUCTS, ...HOUSE_PRODUCTS];

export function getProductsBySubcategory(categorySlug: string, subcategorySlug: string): CatalogueProduct[] {
  return PRODUCTS.filter(
    (p) => p.categorySlug === categorySlug && p.subcategorySlug === subcategorySlug && p.status !== "draft",
  );
}

export function getProductsByCategory(categorySlug: string): CatalogueProduct[] {
  return PRODUCTS.filter((p) => p.categorySlug === categorySlug && p.status !== "draft");
}

export function getProduct(categorySlug: string, subcategorySlug: string, productSlug: string): CatalogueProduct | undefined {
  return PRODUCTS.find(
    (p) => p.categorySlug === categorySlug && p.subcategorySlug === subcategorySlug && p.slug === productSlug,
  );
}

/** Alias for the shared slugify() helper (src/lib/slugify.ts) — kept under this name here since
 *  callers in this file's consumers read more clearly as "the subcategory slug", but there's only
 *  one slugify implementation in the app now, not two independently-drifting copies. */
export const subcategorySlugify = slugify;

export function countInSubcategory(categorySlug: string, subcategoryLabel: string): number {
  return getProductsBySubcategory(categorySlug, subcategorySlugify(subcategoryLabel)).length;
}
