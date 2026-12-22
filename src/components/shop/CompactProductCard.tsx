import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import { formatUnitPrice } from "@/lib/pricing/formatUnitPrice";
import { resolveSwatchColour } from "@/lib/colourSwatch";

export type CompactProductCardProps = {
  href: string;
  /** Anchor target for "jump straight to the cheapest qualifying product" links (see the
   *  subcategory listing page's price banner) -- optional since /shop's grid has no such banner. */
  id?: string;
  eyebrow: string | null;
  name: string;
  startingPrice: number | null;
  priceUnit: string;
  /** "priced" shows the real price; anything else shows a genuine, never-fabricated status line
   *  (see resolveProductPriceStatus(), studio/pricing.ts, for what each value actually means). */
  priceStatus: "priced" | "quote_required" | "price_pending";
  /** Whether startingPrice is a genuine BLANK product price (ShopProduct's own field of the same
   *  name, or `!houseProductKind` for a CatalogueProduct caller) -- shows "Blank from $X" only
   *  when true, otherwise plain "From $X" (e.g. a house product whose price already includes
   *  printing, which has no unprinted version to sell at all). */
  isBlankPurchasable: boolean;
  colours: string[];
  sizes: string[];
};

/**
 * The shared "this product's photo isn't available yet" treatment for both /shop (ProductCard.tsx)
 * and the static category/subcategory listing pages -- one implementation so the two surfaces
 * can never visually drift apart (Phase 3, 2026-12-22 directive). Deliberately has NO image frame
 * at all -- not a shrunken one, not an icon-only one -- since any reserved image area for a photo
 * that will never load is still an empty box pretending to be a photo slot. Real colour/size info
 * fills the space a photo would have used instead, never a fabricated image.
 *
 * The moment a product's photo becomes available (resolveHostedImage()/imageManifest.json, or a
 * supplier CDN unblock), its caller stops rendering this component for that product and renders
 * the normal photo card instead -- no change needed here for that to "just work."
 */
export function CompactProductCard({ href, id, eyebrow, name, startingPrice, priceUnit, priceStatus, isBlankPurchasable, colours, sizes }: CompactProductCardProps) {
  const resolvedSwatches = [...new Set(colours.map(resolveSwatchColour).filter((c): c is string => c !== null))].slice(0, 5);
  const sizeRange = sizes.length > 0 ? (sizes.length === 1 ? sizes[0] : `${sizes[0]}–${sizes[sizes.length - 1]}`) : null;

  return (
    <Link
      id={id}
      href={href}
      className="group flex h-full scroll-mt-28 flex-col rounded-2xl bg-white p-5 ring-0 ring-orange/50 ring-offset-4 transition-shadow duration-700 [&:target]:ring-4"
    >
      {eyebrow && <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">{eyebrow}</p>}
      <h3 className="mt-1 line-clamp-2 h-[3rem] font-display font-semibold text-ink-900">{name}</h3>

      {(resolvedSwatches.length > 0 || colours.length > 0 || sizeRange) && (
        <div className="mt-2 flex flex-col gap-1.5">
          {resolvedSwatches.length > 0 && (
            <div className="flex items-center gap-1.5" aria-hidden>
              {resolvedSwatches.map((hex) => (
                <span key={hex} className="size-3.5 rounded-full ring-1 ring-inset ring-ink-950/10" style={{ backgroundColor: hex }} />
              ))}
            </div>
          )}
          <p className="text-xs text-muted">
            {colours.length > 0 && `${colours.length} colour${colours.length === 1 ? "" : "s"}`}
            {colours.length > 0 && sizeRange && " · "}
            {sizeRange && `Sizes ${sizeRange}`}
          </p>
        </div>
      )}

      <div className="mt-auto pt-3">
        <p className="text-sm font-semibold text-ink-900">
          {priceStatus === "priced" && startingPrice !== null ? (
            <>
              {isBlankPurchasable ? "Blank from" : "From"} {formatUnitPrice(startingPrice)}
              <span className="font-normal text-muted"> / {priceUnit}</span>
            </>
          ) : priceStatus === "quote_required" ? (
            <span className="font-normal text-muted">Quote required</span>
          ) : (
            <span className="font-normal text-muted">Price unavailable</span>
          )}
        </p>
        <span className="group/cta mt-3 inline-flex items-center justify-center gap-2 rounded-full bg-ink-950 px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-200 ease-[var(--ease-premium)] hover:bg-maple-gradient hover:text-ink-950">
          View Item
          <ArrowRight className="size-3.5 transition-transform duration-200 ease-[var(--ease-premium)] group-hover/cta:translate-x-0.5" weight="bold" />
        </span>
      </div>
    </Link>
  );
}
