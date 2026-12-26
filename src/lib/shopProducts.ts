import { PRODUCT_CATEGORIES } from "@/lib/constants";
import { slugify } from "@/lib/slugify";
import { getProductsBySubcategory } from "@/lib/products";
import { defaultColourFor, heroImageFor } from "@/lib/productVariant";
import { priceUnitLabel, retailProductName } from "@/lib/houseProducts/pricing/bundles";
import { resolveSubcategoryImage } from "@/lib/subcategoryImage";
import { catalogueDisplayPrice, resolveProductPriceStatus, type ProductPriceStatus } from "@/lib/studio/pricing";

export type ShopProduct = {
  id: string;
  name: string;
  categorySlug: string;
  categoryName: string;
  subcategorySlug: string;
  subcategoryName: string;
  /** Real catalogue brand (e.g. "Gildan", "ATC") — null for the generic subcategory-placeholder
   *  tile (no single SKU, so no one brand to show). Carried through specifically so a card can
   *  show truthful, specific product identity when its photo is unavailable (a confirmed-blocked
   *  supplier CDN, see shopQuery.ts) instead of a bare "Image coming soon" with nothing else to
   *  distinguish one listing from another — never a substitute for the photo itself, never
   *  invented when the catalogue doesn't have it. */
  brandName: string | null;
  /** Null when no real product photo and no sibling subcategory photo exists yet for this
   *  category — an honest "no photo yet", not a link to a file that doesn't exist. */
  image: string | null;
  /** The colour the card's image actually shows — the product page's own initial colour
   *  (ProductDetail.tsx) is computed by calling the exact same defaultColourFor() on the exact
   *  same product record, so this never needs to travel through the URL to "arrive" correctly;
   *  it's carried by never having two independent guesses in the first place. Kept on the type
   *  anyway so tests/consumers can assert card and destination agree without recomputing it. */
  defaultColour: string | null;
  href: string;
  /** The BLANK retail starting price (catalogueDisplayPrice() — see studio/pricing.ts), never the
   *  chart-inclusive customized price. Null when no real catalogue product exists for this
   *  subcategory yet, or when pricing genuinely isn't resolvable (not a guess, an honest
   *  "not priced"). */
  startingPrice: number | null;
  /** What startingPrice buys — "unit" for most products, e.g. "case of 36" for bundle products. */
  priceUnit: string;
  /** Why startingPrice is null, when it is — see resolveProductPriceStatus() (studio/pricing.ts)
   *  for the full distinction between a genuine, permanent quote-required decision and a
   *  currently-unresolved supplier-data gap. Always "priced" when startingPrice is non-null. */
  priceStatus: ProductPriceStatus;
  /** Real catalogue colour/size names -- empty arrays for the generic subcategory-placeholder tile
   *  (no single SKU). Added 2026-12-22 so a card whose photo is unavailable can show genuinely
   *  useful product info (colour count/swatches, size range) instead of empty space, the same
   *  info the static category pages already show -- see CompactProductCard.tsx. */
  colours: string[];
  sizes: string[];
  /** True when startingPrice is a genuine BLANK garment/product price (catalogueDisplayPrice()
   *  subtracted a real print-cost-chart first-location charge -- see blankUnitPrice(),
   *  studio/pricing.ts). False for any `houseProductKind` product (business cards, stickers,
   *  mugs, promo items, signs, packaging, ...) -- these have no "blank, unprinted" version to
   *  sell at all; their startingPrice already IS the complete, purchasable price. Added
   *  2026-12-23 after "Blank from $0.35" was found on Business Printing, which is inherently
   *  print-only -- callers must use this to decide "Blank from $X" vs plain "From $X" wording,
   *  never assume every collection is blank-purchasable. */
  isBlankPurchasable: boolean;
};

// Where real catalogue data exists (currently: T-shirts, imported from S&S — see
// catalogue-engine/PHASE_3_TSHIRTS.md), each real product gets its own tile with a real price.
// Everywhere else, there's still no per-SKU catalogue, so a subcategory *is* the product, same as
// before — one representative tile, no price shown (never fabricated).
export const SHOP_PRODUCTS: ShopProduct[] = PRODUCT_CATEGORIES.flatMap((cat) =>
  cat.subcategories.flatMap((sub) => {
    const subSlug = slugify(sub);
    const realProducts = getProductsBySubcategory(cat.slug, subSlug);

    if (realProducts.length > 0) {
      return realProducts.map((p) => {
        const defaultColour = defaultColourFor(p);
        const hero = defaultColour ? heroImageFor(p, defaultColour) : (p.images[0] ?? null);
        return {
          id: `${cat.slug}-${subSlug}-${p.slug}`,
          name: retailProductName(p),
          categorySlug: cat.slug,
          categoryName: cat.name,
          subcategorySlug: subSlug,
          subcategoryName: sub,
          brandName: p.brandName || null,
          image: hero?.url ?? resolveSubcategoryImage(cat.slug, subSlug),
          defaultColour: defaultColour || null,
          href: `/products/${cat.slug}/${subSlug}/${p.slug}`,
          startingPrice: catalogueDisplayPrice(p),
          priceUnit: priceUnitLabel(p),
          priceStatus: resolveProductPriceStatus(p),
          colours: p.colours,
          sizes: p.sizes,
          isBlankPurchasable: !p.houseProductKind,
        };
      });
    }

    return [
      {
        id: `${cat.slug}-${subSlug}`,
        name: sub,
        categorySlug: cat.slug,
        categoryName: cat.name,
        subcategorySlug: subSlug,
        subcategoryName: sub,
        brandName: null,
        image: resolveSubcategoryImage(cat.slug, subSlug),
        defaultColour: null,
        href: `/products/${cat.slug}`,
        startingPrice: null,
        priceUnit: "unit",
        // No real catalogue product exists for this subcategory yet at all -- not a quote-required
        // decision, closer in spirit to "pending real catalogue data."
        priceStatus: "price_pending",
        colours: [],
        sizes: [],
        isBlankPurchasable: false,
      },
    ];
  }),
);
