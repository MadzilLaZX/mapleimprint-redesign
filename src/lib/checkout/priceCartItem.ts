import type { SupabaseClient } from "@supabase/supabase-js";
import { getProduct, type CatalogueProduct } from "@/lib/products";
import { blankUnitPrice, calculateCustomizePrice } from "@/lib/studio/pricing";
import { bundleTotalPrice, isValidBundleOption, retailBundleEntryFor } from "@/lib/houseProducts/pricing/bundles";
import { quoteSticker, type StickerQuoteInput } from "@/lib/houseProducts/pricing/stickers";
import { quoteLabel, type LabelQuoteInput } from "@/lib/houseProducts/pricing/labels";
import { quotePoster, type PosterQuoteInput } from "@/lib/houseProducts/pricing/posters";
import { quoteSign, type SignQuoteInput } from "@/lib/houseProducts/pricing/signs";
import { quotePromo, type PromoQuoteInput } from "@/lib/houseProducts/pricing/promo";
import { quotePackaging, type PackagingQuoteInput } from "@/lib/houseProducts/pricing/packaging";
import { quoteBusinessCard, type CardQuoteInput } from "@/lib/houseProducts/pricing/businessCards";
import { quotePostcard, type PostcardQuoteInput } from "@/lib/houseProducts/pricing/postcards";
import { quoteFlyer, type FlyerQuoteInput } from "@/lib/houseProducts/pricing/flyers";
import { isQuoteError } from "@/lib/houseProducts/pricing/types";
import { calculateEngravingTotalCents, engravingConfigFor, isEngravingProduct } from "@/lib/studio/engravingCustomization";
import type { DesignProjectRecord } from "@/lib/studio/types";
import { buildProductId } from "./packagingProfiles";
import { inventoryProvider as defaultInventoryProvider, type InventoryProvider } from "./inventoryProvider";

/** Authoritative server-side recompute for the non-apparel/headwear decorated house-product kinds
 *  (stickers, labels, posters, signs, promo items, packaging, business cards/postcards/flyers) --
 *  each one's own quoteX() pricing function, called here with the structured input the
 *  configurator stored at creation time (PricingSnapshot.houseProductQuoteInput), the same way
 *  calculateCustomizePrice() is the authority for apparel/headwear. Returns null -- never throws
 *  -- when the kind isn't recognized, no input was stored (a design created before this field
 *  existed), or the stored input doesn't produce a valid quote (a malformed/tampered input is
 *  treated exactly like "can't verify," not trusted); callers fall back to the pre-existing
 *  snapshot-trust behavior in that case, which is a named, disclosed degradation, not a crash. */
function recomputeHouseProductTotalCents(
  houseProductKind: CatalogueProduct["houseProductKind"],
  input: Record<string, unknown> | null | undefined,
): number | null {
  if (!houseProductKind || !input) return null;
  try {
    switch (houseProductKind) {
      case "sticker": {
        const r = quoteSticker(input as unknown as StickerQuoteInput);
        return isQuoteError(r) ? null : r.totalCents;
      }
      case "label": {
        const r = quoteLabel(input as unknown as LabelQuoteInput);
        return isQuoteError(r) ? null : r.totalCents;
      }
      case "poster": {
        const r = quotePoster(input as unknown as PosterQuoteInput);
        return isQuoteError(r) ? null : r.totalCents;
      }
      case "sign-yard":
      case "sign-rigid":
      case "sign-window-cling": {
        const r = quoteSign(input as unknown as SignQuoteInput);
        return isQuoteError(r) ? null : r.totalCents;
      }
      case "promo-tote-bag":
      case "promo-pen":
      case "promo-notebook":
      case "promo-keychain":
      case "promo-magnet":
      case "promo-phone-stand":
      case "promo-coaster": {
        const r = quotePromo(input as unknown as PromoQuoteInput);
        return isQuoteError(r) ? null : r.totalCents;
      }
      case "packaging-product-box":
      case "packaging-mailer-box":
      case "packaging-tissue-paper":
      case "packaging-tape": {
        const r = quotePackaging(input as unknown as PackagingQuoteInput);
        return isQuoteError(r) ? null : r.totalCents;
      }
      case "business-card": {
        const r = quoteBusinessCard(input as unknown as CardQuoteInput);
        return isQuoteError(r) ? null : r.totalCents;
      }
      case "postcard": {
        const r = quotePostcard(input as unknown as PostcardQuoteInput);
        return isQuoteError(r) ? null : r.totalCents;
      }
      case "flyer": {
        const r = quoteFlyer(input as unknown as FlyerQuoteInput);
        return isQuoteError(r) ? null : r.totalCents;
      }
      default:
        return null;
    }
  } catch (err) {
    console.error(`[checkout] house-product price recompute failed for kind "${houseProductKind}":`, err);
    return null;
  }
}

/** The subset of CartItem the browser posts to the checkout endpoints — deliberately NOT the
 *  full CartItem type, since price-bearing fields (startingPrice, priceTiers) are read here only
 *  to know WHICH item is being priced, never trusted as the actual price. */
export interface CheckoutCartItemInput {
  id: string;
  name: string;
  categorySlug: string;
  categoryName: string;
  quantity: number;
  colourName?: string;
  sizeBreakdown?: { size: string; qty: number }[];
  customizationType?: "BLANK" | "CUSTOM" | "MAPLE_DESIGNER";
  designProjectId?: string;
  designFrozenRevision?: number;
  productSlug?: string;
  subcategorySlug?: string;
}

export interface PricedCartLine {
  cartItemId: string;
  productName: string;
  categorySlug: string;
  colourName: string | null;
  sizeBreakdown: { size: string; qty: number }[] | null;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
  customizationType: string | null;
  designProjectId: string | null;
  designFrozenRevision: number | null;
  designSnapshot: DesignProjectRecord | null;
  /** Per-unit shipping weight in lb, for estimateParcelWeightLb() (canadaPostShippingProvider.ts).
   *  Null whenever the underlying CatalogueProduct doesn't carry an authoritative weight yet --
   *  see lineShippingWeightLb() below, the single source of truth every branch of this function
   *  uses so a CUSTOM-decorated item and a BLANK purchase of the same product always agree. */
  unitWeightLb: number | null;
  /** buildProductId()'s output (packagingProfiles.ts) for the underlying catalogue product, for
   *  real-packaging-profile lookups -- null only when that product can no longer be resolved
   *  (e.g. a CUSTOM design frozen against a product since removed from the catalogue), the same
   *  case lineShippingWeightLb() above already handles by returning null rather than guessing. */
  productId: string | null;
  /** Round 6 Phase 8: the underlying catalogue product's real wholesale-supplier identity, copied
   *  verbatim from CatalogueProduct.supplierRef (see products.ts) -- server-derived only, never
   *  from anything the browser submitted, so a customer's own cart-item payload can't claim a
   *  supplier reference that isn't real. The route that writes MapleOrderLine (api/checkout/pay)
   *  copies this straight onto the order line as a point-in-time snapshot, same denormalization
   *  pattern as designSnapshot/pricingSnapshot elsewhere on this table, so it survives any later
   *  catalogue change. Null today for every product -- see lineSupplierRef() below. */
  supplierRef: CatalogueProduct["supplierRef"];
}

/** A catalogue product's own shippingWeightLb when known, otherwise null -- never a guess, and
 *  never derived from the item's price/quantity/customization. Decoration (print/embroidery) is
 *  treated as adding no meaningful weight over the blank garment -- a documented simplification,
 *  not an attempt at exact precision. */
export function lineShippingWeightLb(product: { shippingWeightLb?: number | null } | null | undefined): number | null {
  return product?.shippingWeightLb ?? null;
}

/** Round 6 Phase 8: same null-when-unresolved contract as lineShippingWeightLb() above, for the
 *  product's real wholesale-supplier identity instead of its weight. */
export function lineSupplierRef(product: { supplierRef?: CatalogueProduct["supplierRef"] } | null | undefined): CatalogueProduct["supplierRef"] {
  return product?.supplierRef ?? null;
}

export type PriceCartItemResult =
  | { ok: true; line: PricedCartLine }
  | { ok: false; cartItemId: string; reason: string };

function toCents(dollars: number): number {
  return Math.round(dollars * 100);
}

/** Runs the configured InventoryProvider and returns a rejection reason, or null when the item is
 *  available. Fail-closed by design: a thrown error (e.g. a future live-supplier implementation's
 *  API call failing) is treated exactly like an explicit `available: false` — this function must
 *  never let an exception propagate into "the item silently passes." */
async function checkInventoryOrReject(
  provider: InventoryProvider,
  input: Parameters<InventoryProvider["checkAvailability"]>[0],
): Promise<string | null> {
  try {
    const result = await provider.checkAvailability(input);
    return result.available ? null : result.reason;
  } catch (err) {
    console.error("[checkout] inventory availability check failed:", err);
    return "We couldn't confirm this item is available right now. Please try again.";
  }
}

/** Recomputes a single cart line's price server-side. True without exception for BLANK lines; for
 *  CUSTOM lines on apparel/headwear (chart-priced) products, via calculateCustomizePrice(); and
 *  for CUSTOM lines on every other house-product kind with a wired quoteX() pricing function
 *  (stickers, labels, posters, signs, promo items, packaging, business cards/postcards/flyers) via
 *  recomputeHouseProductTotalCents() above, keyed off PricingSnapshot.houseProductQuoteInput.
 *  Banners/drinkware (no live Studio-reachable product uses the former; the latter is quote-only,
 *  rejected above) and any design created before houseProductQuoteInput existed fall back to
 *  trusting the stored snapshot -- a narrow, disclosed residual case, not the general rule it used
 *  to be. Used by both /api/checkout/quote (display) and /api/checkout/pay (the authoritative
 *  recompute immediately before charging), so the two can't drift apart.
 *
 *  `inventoryProvider` defaults to the real singleton -- every real caller (both checkout routes)
 *  omits it and gets today's actual catalogue-variant check. The parameter exists so tests can
 *  inject a provider that fails/throws to prove the fail-closed contract, without touching
 *  production wiring. */
export async function priceCartItem(
  item: CheckoutCartItemInput,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseAdmin: SupabaseClient<any, any, any>,
  inventoryProvider: InventoryProvider = defaultInventoryProvider,
): Promise<PriceCartItemResult> {
  if (item.customizationType === "CUSTOM") {
    if (!item.designProjectId) {
      return { ok: false, cartItemId: item.id, reason: "This custom item is missing its design." };
    }
    const { data: project, error } = await supabaseAdmin
      .from("DesignProject")
      .select("frozenAt, designSnapshot, frozenRevision")
      .eq("id", item.designProjectId)
      .maybeSingle();
    if (error) {
      console.error("[checkout] design lookup failed:", error);
      return { ok: false, cartItemId: item.id, reason: "Couldn't load this design. Please try again." };
    }
    if (!project) return { ok: false, cartItemId: item.id, reason: "This design could not be found." };
    if (!project.frozenAt || !project.designSnapshot) {
      return { ok: false, cartItemId: item.id, reason: "This design hasn't been finalized yet." };
    }
    if (
      item.designFrozenRevision !== undefined &&
      item.designFrozenRevision !== project.frozenRevision
    ) {
      return {
        ok: false,
        cartItemId: item.id,
        reason: "This design has changed since it was added to your cart. Remove it and add it again.",
      };
    }

    const snapshot = project.designSnapshot as DesignProjectRecord;

    // Drinkware has no automated print-pricing rule — a customized drinkware design is finalized
    // through Request a Quote, not instant checkout (see the plan; its pricingSnapshot deliberately
    // carries no print cost). This is a defensive guardrail: the Studio finish flow already routes
    // drinkware to the quote handoff, so a drinkware CUSTOM line should never reach here — but if
    // one somehow does, reject it to quote rather than charge a base-only price that omits printing.
    if (snapshot.categorySlug === "drinkware") {
      return {
        ok: false,
        cartItemId: item.id,
        reason: "Custom drinkware is priced by quote — please submit it through Request a Quote so we can confirm printing.",
      };
    }

    // Canvas prints (Round 4 Phase 3): same guardrail as drinkware above, for the same reason --
    // requiresQuote is true because no automated production cost has been confirmed for ANY
    // canvas-print configuration (not even a blank/starting price, see canvasPrintCustomization.ts
    // and wallArtsCatalog.ts), so Studio's own finish flow always routes it to Request a Quote, never
    // the cart. Without this explicit guard, a CUSTOM line for a canvas print would fall through to
    // the generic dispatch below: no quoteX() recompute exists for "canvas-print" and
    // calculateCustomizePrice() only matches apparel/headwear, so it would land on the final
    // trust-the-client fallback and charge whatever `snapshot.pricingSnapshot` says -- and RLS lets
    // a session PATCH its own DesignProject row, including pricingSnapshot, directly. Rejecting here
    // closes that gap the same way it's already closed for engraving and drinkware.
    if (snapshot.categorySlug === "wall-arts" && snapshot.subcategorySlug === "canvas-prints") {
      return {
        ok: false,
        cartItemId: item.id,
        reason: "Custom canvas prints are priced by quote — please submit it through Request a Quote so we can confirm printing.",
      };
    }

    if (snapshot.totalQuantity < 1) {
      return { ok: false, cartItemId: item.id, reason: "This design has no valid pricing." };
    }

    // The frozen design snapshot carries the same catalogue identity (category/subcategory/slug)
    // the BLANK branch below looks up directly -- reusing it here means a CUSTOM-decorated item
    // and a BLANK purchase of the same product always report the same shipping weight, and gives
    // this branch its own authoritative product to price and validate against, instead of relying
    // solely on whatever the browser's pricingSnapshot claims.
    const underlyingProduct = getProduct(snapshot.categorySlug, snapshot.subcategorySlug, snapshot.productSlug);
    // A design frozen against a product since removed from the catalogue -- missing inventory
    // information is never treated as confirmed available (see inventoryProvider.ts's own
    // contract), so this can no longer complete checkout, not just lose its shipping weight.
    if (!underlyingProduct) {
      return { ok: false, cartItemId: item.id, reason: "This product is no longer available. Please remove it from your cart." };
    }
    // A design for a product that has since been unpublished back to draft -- same rule the BLANK
    // branch below already enforces; a CUSTOM line has no reason to be exempt from it.
    if (underlyingProduct.status === "draft") {
      return { ok: false, cartItemId: item.id, reason: "This product isn't available yet." };
    }

    const locations = Math.max(
      1,
      snapshot.sides.filter((s) => s.objects.length > 0).length,
    );

    // Price-list house products (Round 5 Phase 3): same guardrail shape as drinkware/canvas-prints
    // above, for the same reason -- PriceListConfigurator.tsx's own comment says it plainly,
    // "there's no Studio template or server-side checkout pricing for these yet," ordered entirely
    // by quote (its "Request this order" button never adds a cart item at all). The real UI never
    // offers a Customize/Studio entry point for one of these either (resolveProductCapability()
    // returns canCustomizeOnline: false), but POST /api/studio itself never enforced that -- a
    // CUSTOM line for one of these, created by calling that route directly, would otherwise fall
    // through to the generic dispatch below. Before this guard, that dispatch was a real, confirmed
    // pricing-integrity bug, not just a theoretical one: product.priceTiers on a price-list product
    // is ITS OWN quantity-discount ladder, a completely different structure that happens to share a
    // field name with catalogue-engine's apparel-chart output -- so calculateCustomizePrice() (via
    // blankUnitPrice()) was subtracting the apparel chart's $20 first-location cost from prices as
    // low as $0.39, producing a genuinely NEGATIVE total once quantity crossed into a higher
    // apparel-chart tier (confirmed: -$1,261.00 at quantity 100 for the real "loyalty-cards"
    // product, one of 29 real published price-list products that could all reach this). Rejecting
    // here closes it the same way it's already closed for drinkware/canvas-prints/engraving, and
    // blankUnitPrice() itself was ALSO hardened (pricing.ts) as a second, independent backstop.
    if (underlyingProduct.houseProductKind === "price-list") {
      return {
        ok: false,
        cartItemId: item.id,
        reason: "This item is priced by quote — please submit it through Request a Quote so we can confirm your order.",
      };
    }

    // Engraving (Round 4 Phase 12; routing flipped to quote-only in Round 5C per the owner's
    // explicit confirmation -- docs/ROUND-5C-REQUIREMENTS.md's "personalized engraving quotation"):
    // a CUSTOM (personalized) engraving design is now priced-by-quote, same guardrail shape as
    // drinkware/canvas-prints above -- Studio's own finish flow (StudioClient.tsx's requiresQuote,
    // sourced from this same engravingConfigFor()) never offers a cart path for one anymore, but
    // POST /api/studio itself never enforced that, so a CUSTOM line created by calling the checkout
    // route directly would otherwise still reach the instant-checkout pricing below. The flat,
    // owner-set per-item pricing logic (calculateEngravingTotalCents) is deliberately PRESERVED,
    // not deleted -- flipping engravingConfigFor()'s requiresQuote back to false is the single,
    // centralized change needed to re-enable instant checkout here and in StudioClient together.
    //
    // SECURITY (found this round verifying the quote-routing change): this branch previously
    // matched on `underlyingProduct.houseProductKind === "engraving"` -- but NONE of the 18
    // currently-LIVE engraving-slug products (jotoGiftsCatalog.ts) actually set that field; only
    // the 28 still-draft entries (engravingCatalogDraft.ts) do. So for the entire live catalogue,
    // this branch was unreachable dead code, and a CUSTOM engraving checkout fell through all the
    // way to the final "browser-supplied pricingSnapshot" fallback below -- a real, pre-existing
    // price-tampering gap (RLS lets a session PATCH its own DesignProject's pricingSnapshot),
    // despite an old comment on the price-list guard above claiming this was "already closed...for
    // engraving." Switched to isEngravingProduct()'s categorySlug check, the same
    // detection this module's own header comment establishes as authoritative specifically
    // because houseProductKind isn't reliably present on the records this needs to match.
    if (isEngravingProduct({ categorySlug: underlyingProduct.categorySlug })) {
      const engravingConfig = engravingConfigFor({ categorySlug: underlyingProduct.categorySlug });
      if (engravingConfig?.requiresQuote) {
        return {
          ok: false,
          cartItemId: item.id,
          reason: "Custom engraving is priced by quote — please submit it through Request a Quote so we can confirm your order.",
        };
      }
      if (typeof underlyingProduct.startingPrice !== "number") {
        return { ok: false, cartItemId: item.id, reason: "This design has no valid pricing." };
      }
      const engravingCents = calculateEngravingTotalCents(underlyingProduct.startingPrice, snapshot.totalQuantity);
      const inventoryRejection = await checkInventoryOrReject(inventoryProvider, {
        product: underlyingProduct,
        colourName: snapshot.colourName,
        sizeBreakdown: snapshot.sizeBreakdown,
        quantity: snapshot.totalQuantity,
      });
      if (inventoryRejection) {
        return { ok: false, cartItemId: item.id, reason: inventoryRejection };
      }
      return {
        ok: true,
        line: {
          cartItemId: item.id,
          productName: snapshot.productName,
          categorySlug: snapshot.categorySlug,
          colourName: snapshot.colourName,
          sizeBreakdown: snapshot.sizeBreakdown,
          quantity: snapshot.totalQuantity,
          unitPriceCents: Math.round(engravingCents / snapshot.totalQuantity),
          lineTotalCents: engravingCents,
          customizationType: "CUSTOM",
          designProjectId: item.designProjectId,
          designFrozenRevision: project.frozenRevision,
          designSnapshot: snapshot,
          unitWeightLb: lineShippingWeightLb(underlyingProduct),
          productId: buildProductId(snapshot.categorySlug, snapshot.subcategorySlug, snapshot.productSlug),
          supplierRef: lineSupplierRef(underlyingProduct),
        },
      };
    }

    // Authoritative recompute, not the browser-controlled pricingSnapshot: calculateCustomizePrice
    // returns non-null exactly for the apparel/headwear chart-priced families (pricing.ts's
    // chartFor) -- the same families PricingSnapshot's own field names (chartFirstLocationCost /
    // chartAdditionalLocationCost) describe. RLS lets a session PATCH its own DesignProject row,
    // including pricingSnapshot, directly, so trusting that stored field let a customer set their
    // own price for any apparel/headwear design. Recomputing it here from the real product,
    // quantity, and decorated-location count -- none of them browser-supplied -- closes that gap.
    const recomputed = calculateCustomizePrice(underlyingProduct, snapshot.totalQuantity, locations);
    let total: number;
    if (recomputed) {
      total = recomputed.total;
    } else {
      // Non-apparel/headwear decorated house products (stickers, labels, posters, signs, promo,
      // packaging, business cards/postcards/flyers) each have their own per-kind pricing formula
      // (src/lib/houseProducts/pricing/*.ts's quoteX() functions) -- authoritative server-side
      // recompute for every kind that stored its structured configurator input
      // (PricingSnapshot.houseProductQuoteInput, added alongside this dispatcher).
      const pricing = snapshot.pricingSnapshot;
      if (!pricing) {
        return { ok: false, cartItemId: item.id, reason: "This design has no valid pricing." };
      }
      const houseCents = recomputeHouseProductTotalCents(underlyingProduct.houseProductKind, pricing.houseProductQuoteInput);
      if (houseCents !== null) {
        total = houseCents / 100;
      } else {
        // No recognized houseProductKind, no stored input (a design created before this field
        // existed), or the stored input didn't produce a valid quote -- falls back to the prior
        // (browser-supplied) behavior, a named, disclosed degradation, not a silent cover-up.
        const perUnitPrinting = pricing.chartFirstLocationCost + pricing.chartAdditionalLocationCost * (locations - 1);
        const blankSubtotal = pricing.unitBasePrice * snapshot.totalQuantity;
        const printingSubtotal = perUnitPrinting * snapshot.totalQuantity;
        total = blankSubtotal + pricing.designFee + printingSubtotal;
      }
    }

    const inventoryRejection = await checkInventoryOrReject(inventoryProvider, {
      product: underlyingProduct,
      colourName: snapshot.colourName,
      sizeBreakdown: snapshot.sizeBreakdown,
      quantity: snapshot.totalQuantity,
    });
    if (inventoryRejection) {
      return { ok: false, cartItemId: item.id, reason: inventoryRejection };
    }

    return {
      ok: true,
      line: {
        cartItemId: item.id,
        productName: snapshot.productName,
        categorySlug: snapshot.categorySlug,
        colourName: snapshot.colourName,
        sizeBreakdown: snapshot.sizeBreakdown,
        quantity: snapshot.totalQuantity,
        unitPriceCents: Math.round(toCents(total) / snapshot.totalQuantity),
        lineTotalCents: toCents(total),
        customizationType: "CUSTOM",
        designProjectId: item.designProjectId,
        designFrozenRevision: project.frozenRevision,
        designSnapshot: snapshot,
        unitWeightLb: lineShippingWeightLb(underlyingProduct),
        productId: buildProductId(snapshot.categorySlug, snapshot.subcategorySlug, snapshot.productSlug),
        supplierRef: lineSupplierRef(underlyingProduct),
      },
    };
  }

  if (item.customizationType === "BLANK") {
    if (!item.productSlug || !item.subcategorySlug) {
      return { ok: false, cartItemId: item.id, reason: "This item is missing product information." };
    }
    if (!Number.isInteger(item.quantity) || item.quantity < 1) {
      return { ok: false, cartItemId: item.id, reason: "Invalid quantity." };
    }
    const product = getProduct(item.categorySlug, item.subcategorySlug, item.productSlug);
    if (!product) return { ok: false, cartItemId: item.id, reason: "This product could not be found." };
    if (product.status === "draft") {
      return { ok: false, cartItemId: item.id, reason: "This product isn't available yet." };
    }
    // Supplier-bundle products (cases/packs): quantity is the number of bundles, priced off the
    // same tier ladder the product page showed (bundles.ts) — never the cart's stored price.
    if (product.bundlePricing && product.bundlePricing.length > 0) {
      const option = item.colourName ?? null;
      if (!isValidBundleOption(product, option)) {
        return { ok: false, cartItemId: item.id, reason: "The option chosen for this item is no longer available." };
      }
      const entry = retailBundleEntryFor(product, option);
      // lineTotalCents comes from bundleTotalPrice() directly, in one shot -- NEVER from a
      // per-unit price rounded to the cent and multiplied back out by item.quantity. At large
      // quantities that reconstruction can itself swing by tens of dollars between adjacent
      // quantities (see bundleTotalPrice's own comment) and would silently reopen the exact
      // "ordering more costs less" bug this computation exists to close. unitPriceCents below is
      // derived FROM the real total purely for display -- it is never used to recompute a total.
      const lineTotal = entry ? bundleTotalPrice(entry, item.quantity) : null;
      if (lineTotal === null) {
        return { ok: false, cartItemId: item.id, reason: "This quantity isn't available for this item." };
      }
      const lineTotalCents = toCents(lineTotal);
      return {
        ok: true,
        line: {
          cartItemId: item.id,
          productName: option ? `${product.name} — ${option}` : product.name,
          categorySlug: product.categorySlug,
          colourName: option,
          sizeBreakdown: null,
          quantity: item.quantity,
          unitPriceCents: Math.round(lineTotalCents / item.quantity),
          lineTotalCents,
          customizationType: "BLANK",
          designProjectId: null,
          designFrozenRevision: null,
          designSnapshot: null,
          unitWeightLb: lineShippingWeightLb(product),
          productId: buildProductId(product.categorySlug, product.subcategorySlug, product.slug),
          supplierRef: lineSupplierRef(product),
        },
      };
    }
    // Price-listed print products are ordered by quote until they get real checkout pricing.
    const blank = product.houseProductKind === "price-list" ? null : blankUnitPrice(product);
    if (blank === null) {
      return { ok: false, cartItemId: item.id, reason: "This item requires a custom quote and can't be purchased at checkout yet." };
    }

    const inventoryRejection = await checkInventoryOrReject(inventoryProvider, {
      product,
      colourName: item.colourName ?? null,
      sizeBreakdown: item.sizeBreakdown ?? null,
      quantity: item.quantity,
    });
    if (inventoryRejection) {
      return { ok: false, cartItemId: item.id, reason: inventoryRejection };
    }

    return {
      ok: true,
      line: {
        cartItemId: item.id,
        productName: product.name,
        categorySlug: product.categorySlug,
        colourName: item.colourName ?? null,
        sizeBreakdown: item.sizeBreakdown ?? null,
        quantity: item.quantity,
        unitPriceCents: toCents(blank),
        lineTotalCents: toCents(blank) * item.quantity,
        customizationType: "BLANK",
        designProjectId: null,
        designFrozenRevision: null,
        designSnapshot: null,
        unitWeightLb: lineShippingWeightLb(product),
        productId: buildProductId(product.categorySlug, product.subcategorySlug, product.slug),
        supplierRef: lineSupplierRef(product),
      },
    };
  }

  return {
    ok: false,
    cartItemId: item.id,
    reason: "This item requires a custom quote and can't be purchased at checkout yet.",
  };
}
