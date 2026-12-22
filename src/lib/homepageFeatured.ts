import { SHOP_PRODUCTS, type ShopProduct } from "@/lib/shopProducts";
import { isKnownUnreliableImageHost, pickCheapestRepresentative } from "@/lib/shopQuery";
import { resolveSubcategoryImage } from "@/lib/subcategoryImage";

export type HomepageCollectionCard = {
  kind: "collection";
  label: string;
  href: string;
  image: string;
  /** The lowest catalogueDisplayPrice() among this collection's genuinely "priced" products --
   *  never shown unless a real, purchasable product backs it (see resolveCollectionCard below).
   *  Null means "show the Explore Collection CTA with no price claim," never a guess. */
  startingPrice: number | null;
  priceUnit: string | null;
  /** Whether startingPrice represents a genuine BLANK product price -- see ShopProduct's own
   *  field of the same name. Callers must show "Blank from $X" only when this is true; otherwise
   *  plain "From $X" (e.g. Business Printing, where the price already includes printing). */
  isBlankPurchasable: boolean;
};

export type HomepageFeaturedItem =
  | {
      kind: "product";
      product: ShopProduct;
      /** The collection card to morph this tile into if `product.image` genuinely fails to load
       *  at runtime (see ShopPreview.tsx's onFail wiring) -- this product's own category photo,
       *  label, link and genuine cheapest-in-category price, never a generic broken-icon box and
       *  never a different product's price/photo. Null only if that category has no approved
       *  photography at all yet (resolveSubcategoryImage), in which case the plain ProductImage
       *  icon fallback is the best available option. Precomputed server-side (same request as the
       *  rest of this item) so a runtime image failure never needs a second data fetch. */
      fallback: HomepageCollectionCard | null;
    }
  | HomepageCollectionCard;

/** The collection card a product's own tile morphs into if its photo genuinely fails at runtime
 *  (Phase 3, 2026-12-23 directive -- homepage resilience to supplier image failures). Always
 *  scoped to exactly this product's own category/subcategory, using the same approved category
 *  photography and genuine cheapest-in-category price as a real collection slot would -- so a
 *  failed photo degrades to "here's the category, honestly priced," never a mismatched price or a
 *  raw broken-image icon. */
function resolveProductImageFallback(product: ShopProduct): HomepageCollectionCard | null {
  const image = resolveSubcategoryImage(product.categorySlug, product.subcategorySlug);
  if (!image) return null;

  const siblings = SHOP_PRODUCTS.filter(
    (p) => p.categorySlug === product.categorySlug && p.subcategorySlug === product.subcategorySlug,
  );
  const priced = siblings.filter((p): p is ShopProduct & { startingPrice: number } => p.priceStatus === "priced" && p.startingPrice !== null);
  const cheapest = pickCheapestRepresentative(priced, (p) => p.startingPrice, (p) => p.name);

  return {
    kind: "collection",
    label: product.subcategoryName,
    href: `/products/${product.categorySlug}/${product.subcategorySlug}`,
    image,
    startingPrice: cheapest?.startingPrice ?? null,
    priceUnit: cheapest?.priceUnit ?? null,
    isBlankPurchasable: cheapest?.isBlankPurchasable ?? false,
  };
}

type CuratedSlot =
  | { kind: "product"; productId: string }
  | {
      kind: "collection";
      categorySlug: string;
      subcategorySlug: string;
      label: string;
      /** "subcategory" (default): the card's label, price and link all scope to exactly
       *  categorySlug/subcategorySlug (e.g. "T-Shirts" genuinely means just the t-shirts
       *  subcategory). "category": the label is broader than one subcategory (e.g. "Hats &
       *  Accessories" covers caps/beanies/bags/aprons, not just caps) -- the price scopes to the
       *  WHOLE category and the link goes to the real category hub page
       *  (/products/[category]/page.tsx -- subcategory browse grid, decoration methods, FAQ --
       *  confirmed to already exist; an earlier pass missed it because a glob pattern treated
       *  "[category]" as a character class, not a literal folder name), while subcategorySlug
       *  still only picks which representative photo to show on the homepage tile itself. Added
       *  2026-12-22 after independent browser inspection found three cards whose label promised
       *  more than their link/price actually delivered. */
      scope?: "subcategory" | "category";
      /** Narrows the dynamic cheapest-product search to names matching this pattern, applied
       *  before price comparison -- for slots where "cheapest item in this subcategory/category"
       *  can genuinely be the wrong GARMENT TYPE, not just a merchandising preference. Found via
       *  real ChatGPT-reported repetition (2026-12-23): the Hoodies slot's plain cheapest-in-
       *  subcategory pick was a crewneck fleece (hoodies-sweatshirts legitimately contains
       *  non-hooded crewnecks too, so "cheapest in that subcategory" is not the same claim as
       *  "cheapest hoodie"), and the category-wide Workwear slot's plain cheapest pick was just
       *  another plain T-shirt -- visually indistinguishable from the T-Shirts slot two cards over,
       *  and not what "Workwear & Quarter-Zips" promises. Optional -- most slots (T-Shirts, Polos)
       *  don't need one because their subcategory's cheapest item already IS an accurate example of
       *  the type. Falls back to the unfiltered scope if nothing matches (should not happen for the
       *  two slots that set this, confirmed against the real catalogue), so a slot never silently
       *  disappears over a too-narrow pattern. */
      productTypePattern?: RegExp;
    };

/** Deliberately fixed, apparel-first merchandising order for the homepage "Discover what you can
 *  create" rail (Phase 4, 2026-12-22 directive). Unlike the previous version of this file,
 *  `sortByImageReliability()` is NEVER applied across this list -- the owner explicitly chose
 *  apparel-first even where apparel has no reliable individual photo yet, with an honest
 *  "Explore the collection" card standing in rather than an individual placeholder tile. Each slot
 *  is either a fixed hand-picked product (the two drinkware slots, the bag, the passport holder --
 *  genuinely each category's own representative item, not swappable by price) or a collection
 *  slot for a category/subcategory, which now ALWAYS auto-upgrades to a real product card for
 *  whichever single product is the cheapest genuinely-priced, reliable-photo, adult/unisex item in
 *  that scope (see resolveCollectionCard, pickCheapestRepresentative) -- falling back to the
 *  category's existing approved photo (resolveSubcategoryImage) only when nothing in scope has an
 *  attemptable photo at all. The photo, price and link shown on a collection slot's card always
 *  come from that one resolved product (or that one category fallback) together -- never a
 *  cheaper product's price paired with a different, pricier product's photo or detail link.
 *
 *  REWORKED (2026-12-23): previously each collection slot named one hand-picked
 *  `flagshipProductId`, chosen for photo quality, that auto-upgraded to its own product card the
 *  moment its image host stopped being treated as unreliable. When S&S came off
 *  KNOWN_UNRELIABLE_IMAGE_HOSTS this round, all four hand-picked flagships (an Adidas hoodie, an
 *  Adidas polo, an AllPro quarter-zip, plus the T-shirt flagship) auto-upgraded at once --
 *  surfacing a $108.99 hoodie and a $52.99 polo on the homepage, each far above its own
 *  category's actual cheapest purchasable item, which is exactly the commercial problem reported.
 *  A hand-picked SKU can be a great photo and a bad merchandising choice at the same time; nothing
 *  here was re-picking it as prices/stock changed. Replaced with the fully dynamic selection
 *  below, which can't drift the same way -- it is always today's cheapest adult/unisex item with
 *  a workable photo, recomputed every call. */
const CURATED_SLOTS: CuratedSlot[] = [
  {
    kind: "collection",
    categorySlug: "custom-apparel",
    subcategorySlug: "t-shirts",
    label: "T-Shirts",
  },
  {
    kind: "collection",
    categorySlug: "custom-apparel",
    subcategorySlug: "hoodies-sweatshirts",
    label: "Hoodies & Sweatshirts",
    // "hoodies-sweatshirts" also legitimately contains non-hooded crewnecks (cheaper than any
    // real hoodie in the catalogue) -- without this, the slot's own name promises a hood that
    // the selected photo doesn't have. Matches "Hoodie" and "Hooded ... Sweatshirt" alike.
    productTypePattern: /\bhood(ie|ed)\b/i,
  },
  {
    kind: "collection",
    categorySlug: "custom-apparel",
    subcategorySlug: "polos",
    label: "Polos",
  },
  {
    kind: "collection",
    categorySlug: "workwear-uniforms",
    subcategorySlug: "construction",
    label: "Workwear & Quarter-Zips",
    scope: "category",
    // Category-wide, so the plain cheapest item is just as likely to be a safety T-shirt or cap
    // as an actual piece of outerwear -- "Workwear & Quarter-Zips" specifically promises the
    // latter, and showing another plain T-shirt here reads as a visual duplicate of the T-Shirts
    // slot two cards earlier in the same rail.
    productTypePattern: /quarter-?zip|\bjacket\b|\bsoft-?shell\b/i,
  },
  { kind: "product", productId: "drinkware-mugs-sublimation-mug-11oz-white-case-36" },
  { kind: "product", productId: "drinkware-tumblers-sublimation-skinny-tumbler-20oz-straw-pack-5" },
  { kind: "collection", categorySlug: "hats-accessories", subcategorySlug: "caps", label: "Hats & Accessories", scope: "category" },
  { kind: "product", productId: "gifts-promo-bags-sublimation-tote-bagwhite-navy-blue" },
  { kind: "product", productId: "personalized-engraving-business-gifts-engraving-leather-passport-holder-pack-5" },
  // "Business Printing" (not "Printing & Signage" -- found 2026-12-23, via the owner's own live
  // inspection: Signs & Banners is a genuinely separate PRODUCT_CATEGORIES entry, not part of this
  // category, so "Printing & Signage" promised more than this card's category/price ever covered).
  { kind: "collection", categorySlug: "business-printing", subcategorySlug: "business-cards", label: "Business Printing", scope: "category" },
];

function resolveProductSlot(productId: string): HomepageFeaturedItem | null {
  const product = SHOP_PRODUCTS.find((p) => p.id === productId);
  if (!product || !product.image) return null;
  return { kind: "product", product, fallback: resolveProductImageFallback(product) };
}

function resolveCollectionCard(slot: Extract<CuratedSlot, { kind: "collection" }>): HomepageFeaturedItem | null {
  const scope = slot.scope ?? "subcategory";
  const siblings = SHOP_PRODUCTS.filter(
    (p) => p.categorySlug === slot.categorySlug && (scope === "category" || p.subcategorySlug === slot.subcategorySlug),
  );
  const priced = siblings.filter((p): p is ShopProduct & { startingPrice: number } => p.priceStatus === "priced" && p.startingPrice !== null);

  // Auto-upgrade to a real product card for whichever single product is the cheapest
  // genuinely-priced, adult/unisex item in scope THAT ALSO has an attemptable photo -- its photo,
  // price and link all come from this one resolved product, so a cheap item can never borrow a
  // different (pricier) product's picture, and an attractive photo can never drag along an
  // unrelated price. Falls through to the plain collection card below only when nothing in scope
  // has a workable photo at all.
  const reliablePhoto = priced.filter((p) => p.image && !isKnownUnreliableImageHost(p.image));
  // Narrow to the accurate garment type first (e.g. real hoodies, not every hoodies-sweatshirts
  // item; real jackets/quarter-zips, not every workwear item) -- falls back to the unfiltered
  // pool if the pattern matches nothing, so a slot never silently vanishes over too-narrow a
  // pattern (not expected to trigger against the real catalogue, but safer than an empty slot).
  const typeAccuratePhoto = slot.productTypePattern
    ? reliablePhoto.filter((p) => slot.productTypePattern!.test(p.name))
    : reliablePhoto;
  const candidatePool = typeAccuratePhoto.length > 0 ? typeAccuratePhoto : reliablePhoto;
  const dynamicFlagship = pickCheapestRepresentative(candidatePool, (p) => p.startingPrice, (p) => p.name);
  if (dynamicFlagship) {
    return { kind: "product", product: dynamicFlagship, fallback: resolveProductImageFallback(dynamicFlagship) };
  }

  const image = resolveSubcategoryImage(slot.categorySlug, slot.subcategorySlug);
  if (!image) return null; // No photography at all for this category yet -- drop the slot rather than show an empty tile.

  const cheapest = pickCheapestRepresentative(priced, (p) => p.startingPrice, (p) => p.name);

  return {
    kind: "collection",
    label: slot.label,
    href: scope === "category" ? `/products/${slot.categorySlug}` : `/products/${slot.categorySlug}/${slot.subcategorySlug}`,
    image,
    startingPrice: cheapest?.startingPrice ?? null,
    priceUnit: cheapest?.priceUnit ?? null,
    isBlankPurchasable: cheapest?.isBlankPurchasable ?? false,
  };
}

export function getHomepageFeaturedProducts(): HomepageFeaturedItem[] {
  const resolved: HomepageFeaturedItem[] = [];
  for (const slot of CURATED_SLOTS) {
    const item = slot.kind === "product" ? resolveProductSlot(slot.productId) : resolveCollectionCard(slot);
    if (item) resolved.push(item);
  }
  return resolved;
}
