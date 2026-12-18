import { PRODUCT_CATEGORIES } from "@/lib/constants";
import { slugify } from "@/lib/slugify";
import { getProductsBySubcategory } from "@/lib/products";
import { defaultColourFor, heroImageFor } from "@/lib/productVariant";
import { priceUnitLabel } from "@/lib/houseProducts/pricing/bundles";
import { catalogueDisplayPrice } from "@/lib/studio/pricing";

export type ShopProduct = {
  id: string;
  name: string;
  categorySlug: string;
  categoryName: string;
  subcategorySlug: string;
  subcategoryName: string;
  image: string;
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
          name: p.name,
          categorySlug: cat.slug,
          categoryName: cat.name,
          subcategorySlug: subSlug,
          subcategoryName: sub,
          image: hero?.url ?? `/images/products/subcategories/${cat.slug}/${subSlug}.jpg`,
          defaultColour: defaultColour || null,
          href: `/products/${cat.slug}/${subSlug}/${p.slug}`,
          startingPrice: catalogueDisplayPrice(p),
          priceUnit: priceUnitLabel(p),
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
        image: `/images/products/subcategories/${cat.slug}/${subSlug}.jpg`,
        defaultColour: null,
        href: `/products/${cat.slug}`,
        startingPrice: null,
        priceUnit: "unit",
      },
    ];
  }),
);
