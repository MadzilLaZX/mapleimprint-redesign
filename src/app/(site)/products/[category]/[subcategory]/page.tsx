import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight } from "@phosphor-icons/react/dist/ssr";
import { PageHeader } from "@/components/ui/PageHeader";
import { Section } from "@/components/ui/Section";
import { Reveal } from "@/components/ui/Reveal";
import { ProductImage } from "@/components/ui/ProductImage";
import { FinalCTA } from "@/components/home/FinalCTA";
import { PRODUCT_CATEGORIES } from "@/lib/constants";
import { getProductsBySubcategory, subcategorySlugify } from "@/lib/products";
import { defaultColourFor, heroImageFor } from "@/lib/productVariant";
import { priceUnitLabel } from "@/lib/houseProducts/pricing/bundles";
import { isKnownUnreliableImageHost, partitionByPriceStatus, sortByImageReliability } from "@/lib/shopQuery";
import { catalogueDisplayPrice, resolveProductPriceStatus } from "@/lib/studio/pricing";
import { formatUnitPrice } from "@/lib/pricing/formatUnitPrice";

function findSubcategory(categorySlug: string, subcategorySlug: string) {
  const cat = PRODUCT_CATEGORIES.find((c) => c.slug === categorySlug);
  if (!cat) return null;
  const subLabel = cat.subcategories.find((s) => subcategorySlugify(s) === subcategorySlug);
  if (!subLabel) return null;
  return { cat, subLabel };
}

export function generateStaticParams() {
  return PRODUCT_CATEGORIES.flatMap((cat) =>
    cat.subcategories.map((sub) => ({ category: cat.slug, subcategory: subcategorySlugify(sub) })),
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string; subcategory: string }>;
}): Promise<Metadata> {
  const { category, subcategory } = await params;
  const found = findSubcategory(category, subcategory);
  if (!found) return {};
  return {
    title: `${found.subLabel} — ${found.cat.name}`,
    description: `Browse ${found.subLabel.toLowerCase()} from Maple Imprint, priced per quantity tier with instant customization.`,
    alternates: { canonical: `/products/${category}/${subcategory}` },
  };
}

export default async function SubcategoryPage({
  params,
}: {
  params: Promise<{ category: string; subcategory: string }>;
}) {
  const { category, subcategory } = await params;
  const found = findSubcategory(category, subcategory);
  if (!found) notFound();

  const { cat, subLabel } = found;
  // Priced (checkout-ready) products first, then genuine quote-required (a permanent business/
  // architecture decision), then price-pending last (a genuine, currently-unresolved supplier-data
  // gap -- see resolveProductPriceStatus()'s own header for the full distinction) -- this is a
  // static page built at next build time, so the ordering is baked into the HTML with no
  // client-side reorder.
  const { priced, quoteRequired, pricePending } = partitionByPriceStatus(
    getProductsBySubcategory(category, subcategory),
    resolveProductPriceStatus,
  );
  // Within the priced group: products with a likely-to-load cover image come first, same
  // reliability-based tiebreaker /shop's "featured" sort uses (sortProducts, shopQuery.ts) --
  // this subcategory listing has no sort control at all, so this is its only ordering rule
  // besides priced-first. Computed from the SAME cover resolution the render loop below uses
  // (heroImageFor/defaultColourFor), not a separate guess, so sort order and displayed image can
  // never disagree.
  const resolveCover = (product: (typeof priced)[number]) => heroImageFor(product, defaultColourFor(product)) ?? product.images[0] ?? null;
  const sortedPriced = sortByImageReliability(priced, (p) => resolveCover(p)?.url ?? null);
  const products = [...sortedPriced, ...quoteRequired, ...pricePending];

  // The cheapest genuinely-purchasable blank price in this subcategory, surfaced right under the
  // title -- added 2026-12-22 after the owner found a real $3.99 blank tee that customers would
  // otherwise have had to scroll to position ~145 to discover on its own card. Computed fresh from
  // the same catalogueDisplayPrice() every card below uses, never hardcoded, and never shown
  // unless a real priced product backs it.
  const cheapestPrice = priced.reduce<number | null>((min, p) => {
    const price = catalogueDisplayPrice(p);
    if (price === null) return min;
    return min === null || price < min ? price : min;
  }, null);
  const cheapestPriceUnit = cheapestPrice !== null ? priceUnitLabel(priced.find((p) => catalogueDisplayPrice(p) === cheapestPrice)!) : null;

  // Same catalogue data /shop already sorts/filters over -- linking there instead of rebuilding
  // sort controls on this static page reuses tested functionality rather than duplicating it.
  const sortByPriceHref = `/shop?category=${category}&subcategory=${subcategory}&sort=price-asc`;

  return (
    <>
      <PageHeader
        eyebrow={cat.name}
        title={subLabel}
        description={
          products.length > 0
            ? `${products.length} product${products.length === 1 ? "" : "s"} available, priced per quantity — no minimums to browse.`
            : "New products are being added to this subcategory."
        }
      />

      {cheapestPrice !== null && (
        <div className="border-y border-line bg-white">
          <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-3 px-6 py-4 sm:flex-row sm:items-center lg:px-8">
            <p className="font-display text-lg font-semibold text-ink-900">
              Blanks from {formatUnitPrice(cheapestPrice)}
              <span className="font-normal text-muted"> / {cheapestPriceUnit}</span>
            </p>
            <Link href={sortByPriceHref} className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-900 hover:text-orange">
              Sort by price & filter
              <ArrowUpRight className="size-3.5" weight="bold" />
            </Link>
          </div>
        </div>
      )}

      <Section tone="canvas">
        {products.length === 0 ? (
          <Reveal className="rounded-2xl bg-white p-10 text-center">
            <p className="text-sm text-muted">
              We&apos;re still adding {subLabel.toLowerCase()} to the site. In the meantime, get a
              quote and we&apos;ll help you find the right option.
            </p>
          </Reveal>
        ) : (
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4">
            {products.map((product, i) => {
              // Same resolver ProductDetail.tsx uses for its initial colour — this grid links
              // straight into the product page, so its cover photo must show the same colour the
              // product page will open on (previously both independently guessed from array
              // position and could disagree for the same product). Also the same resolver the
              // sort above used, so order and displayed image can never disagree.
              const cover = resolveCover(product);
              const displayPrice = catalogueDisplayPrice(product);
              // A product whose cover is on a confirmed-blocked supplier CDN will always render
              // ProductImage's fallback -- giving it the same full aspect-[4/5] photo frame as a
              // genuinely photographed product just produces a large empty box. Added 2026-12-22:
              // a compact treatment (smaller square icon, no redundant "Image coming soon" text,
              // colour/size info filling the space a photo would have used) for exactly these
              // products -- every product, price and link is unchanged, only the amount of empty
              // space this specific state occupies.
              const hasReliableImage = !!cover?.url && !isKnownUnreliableImageHost(cover.url);
              return (
                <Reveal key={product.slug} delay={i * 0.04}>
                  <Link
                    href={`/products/${category}/${subcategory}/${product.slug}`}
                    className="group flex h-full flex-col overflow-hidden rounded-2xl bg-white"
                  >
                    <div className={`relative w-full overflow-hidden bg-canvas ${hasReliableImage ? "aspect-[4/5]" : "aspect-[5/2]"}`}>
                      <ProductImage
                        src={cover?.url ?? null}
                        alt={product.name}
                        sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
                        priority={i < 4}
                        showLabel={hasReliableImage}
                        iconClassName={hasReliableImage ? undefined : "size-5"}
                        className="object-cover transition-transform duration-700 ease-[var(--ease-premium)] group-hover:scale-105"
                      />
                    </div>
                    <div className="flex flex-1 flex-col p-4">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted">
                        {product.brandName}
                      </p>
                      <div className="mt-1 flex items-start justify-between gap-2">
                        <h3 className="font-display text-sm font-semibold leading-snug text-ink-900">
                          {product.name}
                        </h3>
                        <ArrowUpRight className="mt-0.5 size-4 shrink-0 text-muted transition-colors group-hover:text-orange" weight="bold" />
                      </div>
                      {!hasReliableImage && (product.colours.length > 0 || product.sizes.length > 0) && (
                        <p className="mt-1 text-xs text-muted">
                          {product.colours.length > 0 && `${product.colours.length} colour${product.colours.length === 1 ? "" : "s"}`}
                          {product.colours.length > 0 && product.sizes.length > 0 && " · "}
                          {product.sizes.length > 0 && `${product.sizes[0]}–${product.sizes[product.sizes.length - 1]}`}
                        </p>
                      )}
                      {displayPrice !== null && (
                        <p className="mt-2 text-sm font-semibold text-ink-900">
                          From ${displayPrice.toFixed(2)}
                          <span className="font-normal text-muted"> / {priceUnitLabel(product)}</span>
                        </p>
                      )}
                    </div>
                  </Link>
                </Reveal>
              );
            })}
          </div>
        )}
      </Section>

      <FinalCTA showStartDesigning={false} />
    </>
  );
}
