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

export type HomepageFeaturedItem = { kind: "product"; product: ShopProduct } | HomepageCollectionCard;

type CuratedSlot =
  | { kind: "product"; productId: string }
  | {
      kind: "collection";
      categorySlug: string;
      subcategorySlug: string;
      label: string;
      /** A specific, hand-picked product this collection would promote to its own product card
       *  the moment it has a real, reliable photo (see resolveCollectionCard). Optional -- a
       *  collection with no obvious flagship SKU just never auto-upgrades, which is fine. */
      flagshipProductId?: string;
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
    };

/** Deliberately fixed, apparel-first merchandising order for the homepage "Discover what you can
 *  create" rail (Phase 4, 2026-12-22 directive). Unlike the previous version of this file,
 *  `sortByImageReliability()` is NEVER applied across this list -- the owner explicitly chose
 *  apparel-first even where apparel has no reliable individual photo yet, with an honest
 *  "Explore the collection" card standing in rather than an individual placeholder tile. Each slot
 *  is either a specific hand-picked product (verified real photography, not a generic stock image)
 *  or a collection card for a category/subcategory using its existing approved category photo
 *  (see resolveSubcategoryImage) -- never a fabricated image, never a different product
 *  masquerading as this one.
 *
 *  UPDATE (2026-12-23): `cdn.ssactivewear.com` (S&S) was removed from
 *  shopQuery.ts's KNOWN_UNRELIABLE_IMAGE_HOSTS -- its "confirmed block" evidence turned out to be
 *  a Cloudflare country/region-ban signature (error 1009), gathered entirely from non-Canadian
 *  testing environments, not something that necessarily affects a real Canadian customer. Any slot
 *  below whose flagshipProductId happens to be S&S-sourced will now auto-upgrade to a real product
 *  card the moment this file runs, with no further change needed here -- that's the whole point of
 *  flagshipProductId existing. Slots whose flagship is SanMar-sourced (still a confirmed,
 *  geography-independent referer block) remain collection cards until that one is actually
 *  resolved with the supplier. */
const CURATED_SLOTS: CuratedSlot[] = [
  {
    kind: "collection",
    categorySlug: "custom-apparel",
    subcategorySlug: "t-shirts",
    label: "T-Shirts",
    flagshipProductId: "custom-apparel-t-shirts-allpro-men-s-pro-lock-performance-t-shirt",
  },
  {
    kind: "collection",
    categorySlug: "custom-apparel",
    subcategorySlug: "hoodies-sweatshirts",
    label: "Hoodies & Sweatshirts",
    flagshipProductId: "custom-apparel-hoodies-sweatshirts-adidas-men-s-ultimate365-elevated-hoodie",
  },
  {
    kind: "collection",
    categorySlug: "custom-apparel",
    subcategorySlug: "polos",
    label: "Polos",
    flagshipProductId: "custom-apparel-polos-adidas-men-s-performance-polo",
  },
  {
    kind: "collection",
    categorySlug: "workwear-uniforms",
    subcategorySlug: "construction",
    label: "Workwear & Quarter-Zips",
    flagshipProductId: "workwear-uniforms-construction-allpro-men-s-pro-lock-performance-m-lange-quarter-zip-pullover",
    scope: "category",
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
  return { kind: "product", product };
}

function resolveCollectionCard(slot: Extract<CuratedSlot, { kind: "collection" }>): HomepageFeaturedItem | null {
  // Auto-upgrade: once the flagship product resolves to a real, non-blocked image (a rehosted
  // manifest entry, a supplier CDN unblock, fresh photography -- doesn't matter which), show it as
  // its own product card instead of the collection card. No further code change needed when that
  // day comes.
  if (slot.flagshipProductId) {
    const flagship = SHOP_PRODUCTS.find((p) => p.id === slot.flagshipProductId);
    if (flagship?.image && !isKnownUnreliableImageHost(flagship.image)) {
      return { kind: "product", product: flagship };
    }
  }

  const image = resolveSubcategoryImage(slot.categorySlug, slot.subcategorySlug);
  if (!image) return null; // No photography at all for this category yet -- drop the slot rather than show an empty tile.

  const scope = slot.scope ?? "subcategory";
  const siblings = SHOP_PRODUCTS.filter(
    (p) => p.categorySlug === slot.categorySlug && (scope === "category" || p.subcategorySlug === slot.subcategorySlug),
  );
  const priced = siblings.filter((p): p is ShopProduct & { startingPrice: number } => p.priceStatus === "priced" && p.startingPrice !== null);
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
