import type { CatalogueProduct } from "./products";

/**
 * MAPLE IMPRINT | FULL CUSTOMER JOURNEY RECOVERY -- Priority 3's "centralized capability
 * resolver." Single source of truth for which purchasing flow a product gets, extracted out of
 * ProductCustomizer.tsx's own dispatch (which now just calls this and renders accordingly) so the
 * decision itself is testable without a DOM (ProductCustomizer.tsx is .tsx, which this project's
 * plain `node --test` runner can't load).
 *
 * Deliberately NEVER infers support from category/subcategory name strings -- every branch below
 * reads only `houseProductKind`, `bundlePricing`, and the real colour/size/variant arrays actually
 * present on the product record, exactly the fields the directive this round asked to gate on.
 */
export type ProductCapabilityKind =
  | "paper-product"
  | "banner"
  | "sticker"
  | "label"
  | "poster"
  | "drinkware"
  | "promo"
  | "sign"
  | "packaging"
  | "bundle"
  | "price-list"
  | "quote-only"
  | "apparel"
  | "canvas-print"
  | "engraving";

export interface ProductCapability {
  kind: ProductCapabilityKind;
  /** True only for products with real catalogued colour/size variants (genuine apparel/
   *  supplier-tracked SKUs) -- never inferred from category. */
  canPurchaseBlank: boolean;
  /** True for anything with a real Studio configurator path (apparel, paper products, banners,
   *  stickers, labels, posters, drinkware, promo, signs, packaging, canvas-print) -- false only for
   *  bundle, price-list, and quote-only, which have no per-unit online design flow today. */
  canCustomizeOnline: boolean;
  /** True only for "bundle" -- the sole kind priced/purchased by case quantity rather than a
   *  single unit price. */
  requiresCaseQuantity: boolean;
  /** True for "quote-only", "canvas-print", and "engraving" -- no automated checkout exists for
   *  any of the three (canvas-print and engraving still get a real Studio editor, unlike plain
   *  quote-only, but the exit flow is identical: Request a Quote, never checkout -- see
   *  canvasPrintCustomization.ts / engravingCustomization.ts).
   *  NOTE: unread by any runtime gating code today -- StudioClient derives its own quote-routing
   *  per product type (drinkwareConfigFor/canvasPrintConfigFor/engravingConfigFor), not from this
   *  field; kept accurate here anyway since this object is the documented single source of truth
   *  for what each kind means. */
  requiresQuote: boolean;
}

function capabilityFor(kind: ProductCapabilityKind): ProductCapability {
  return {
    kind,
    canPurchaseBlank: kind === "apparel",
    canCustomizeOnline: kind !== "bundle" && kind !== "price-list" && kind !== "quote-only",
    requiresCaseQuantity: kind === "bundle",
    // Round 5C Final Completion Directive: flipped to require a quote, per the owner's explicit
    // confirmation that engraving should follow docs/ROUND-5C-REQUIREMENTS.md's original
    // "personalized engraving quotation" requirement, not an instant-checkout flat price --
    // despite every entry's startingPrice being a real, owner-set flat "Suggested sell CAD" price
    // (see engravingCatalogDraft.ts's header). That pricing logic is preserved unchanged
    // (calculateEngravingTotalCents, engravingCustomization.ts) for a straightforward future
    // flip back to instant checkout -- see engravingConfigFor()'s own comment, the single
    // centralized place that change would be made.
    requiresQuote: kind === "quote-only" || kind === "canvas-print" || kind === "engraving",
  };
}

export function resolveProductCapability(product: CatalogueProduct): ProductCapability {
  const kind = product.houseProductKind;

  if (kind === "business-card" || kind === "flyer" || kind === "postcard") return capabilityFor("paper-product");
  if (kind === "banner") return capabilityFor("banner");
  if (kind === "sticker") return capabilityFor("sticker");
  if (kind === "label") return capabilityFor("label");
  if (kind === "poster") return capabilityFor("poster");
  if (kind?.startsWith("drinkware-")) return capabilityFor("drinkware");
  if (kind?.startsWith("promo-")) return capabilityFor("promo");
  if (kind === "sign-yard" || kind === "sign-rigid" || kind === "sign-window-cling") return capabilityFor("sign");
  if (kind === "packaging-product-box" || kind === "packaging-mailer-box" || kind === "packaging-tissue-paper" || kind === "packaging-tape") {
    return capabilityFor("packaging");
  }
  if (product.bundlePricing && product.bundlePricing.length > 0) return capabilityFor("bundle");
  if (kind === "price-list") return capabilityFor("price-list");
  if (kind === "quote-only") return capabilityFor("quote-only");
  if (kind === "canvas-print") return capabilityFor("canvas-print");
  if (kind === "engraving") return capabilityFor("engraving");

  // SAFETY NET (confirmed this round: zero currently-published products hit this today -- see
  // this function's own test for the exact catalogue-wide audit). A product with no recognized
  // houseProductKind/bundlePricing AND no real catalogued colour/size/variant data is structurally
  // NOT apparel, whatever category it's filed under -- never hand it the apparel flow (which
  // assumes real garment variants to pick from) just because nothing else matched.
  if (product.colours.length === 0 && product.sizes.length === 0 && product.variants.length === 0) {
    return capabilityFor("quote-only");
  }
  return capabilityFor("apparel");
}
