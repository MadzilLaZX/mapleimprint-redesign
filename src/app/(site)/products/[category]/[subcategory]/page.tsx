import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight } from "@phosphor-icons/react/dist/ssr";
import { PageHeader } from "@/components/ui/PageHeader";
import { Section } from "@/components/ui/Section";
import { Reveal } from "@/components/ui/Reveal";
import { ProductImage } from "@/components/ui/ProductImage";
import { FinalCTA } from "@/components/home/FinalCTA";
import { CompactProductCard } from "@/components/shop/CompactProductCard";
import { PRODUCT_CATEGORIES } from "@/lib/constants";
import { getProductsBySubcategory, subcategorySlugify } from "@/lib/products";
import { defaultColourFor, heroImageFor } from "@/lib/productVariant";
import { priceUnitLabel } from "@/lib/houseProducts/pricing/bundles";
import { isKnownUnreliableImageHost, partitionByPriceStatus, sortByImageReliability } from "@/lib/shopQuery";
import { catalogueDisplayPrice, resolveProductPriceStatus } from "@/lib/studio/pricing";
import { formatUnitPrice } from "@/lib/pricing/formatUnitPrice";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";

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

  // The cheapest genuinely-purchasable blank product in this subcategory, surfaced right under the
  // title -- added 2026-12-22 after the owner found a real $3.99 blank tee that customers would
  // otherwise have had to scroll to position ~145 to discover on its own card. Computed fresh from
  // the same catalogueDisplayPrice() every card below uses, never hardcoded, and never shown unless
  // a real priced product backs it. Tracks the actual PRODUCT (not just the price number) so the
  // banner can link straight to its card via an anchor -- "directly actionable," not just a sort
  // link to a different page (2026-12-23 follow-up).
  const cheapestProduct = priced.reduce<(typeof priced)[number] | null>((min, p) => {
    const price = catalogueDisplayPrice(p);
    if (price === null) return min;
    const minPrice = min ? catalogueDisplayPrice(min) : null;
    return min === null || minPrice === null || price < minPrice ? p : min;
  }, null);
  const cheapestPrice = cheapestProduct ? catalogueDisplayPrice(cheapestProduct) : null;
  const cheapestPriceUnit = cheapestProduct ? priceUnitLabel(cheapestProduct) : null;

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

      {cheapestPrice !== null && cheapestProduct && (
        <div className="border-y border-line bg-white">
          <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-3 px-6 py-4 sm:flex-row sm:items-center lg:px-8">
            {/* A plain <a>, not next/link -- found directly, not assumed: next/link's hash-click
             *  handling for a same-page anchor was landing far past the real target (confirmed via
             *  Playwright, scrollY off by thousands of px from the element's actual position). A
             *  native in-page anchor jump is plain browser behavior with nothing for a router to
             *  get involved in, and is the more correct tool for this regardless. */}
            <a href={`#${cheapestProduct.slug}`} className="group inline-flex items-center gap-1.5 font-display text-lg font-semibold text-ink-900 hover:text-orange">
              Blanks from {formatUnitPrice(cheapestPrice)}
              <span className="font-normal text-muted"> / {cheapestPriceUnit}</span>
              <ArrowUpRight className="size-4 text-muted transition-colors group-hover:text-orange" weight="bold" />
            </a>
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
              const productHref = `/products/${category}/${subcategory}/${product.slug}`;
              // A product whose cover is on a confirmed-blocked supplier CDN will always render
              // ProductImage's fallback -- an empty image frame pretending to be a photo slot.
              // Uses the SAME CompactProductCard /shop uses for exactly this state, so the two
              // surfaces can never visually drift apart (Phase 3, 2026-12-22). Every product,
              // price and link is unchanged -- only how this specific state is presented.
              const hasReliableImage = !!cover?.url && !isKnownUnreliableImageHost(cover.url);
              if (!hasReliableImage) {
                return (
                  <Reveal key={product.slug} delay={i * 0.04}>
                    <CompactProductCard
                      href={productHref}
                      id={product.slug}
                      eyebrow={product.brandName}
                      name={product.name}
                      startingPrice={displayPrice}
                      priceUnit={priceUnitLabel(product)}
                      priceStatus={resolveProductPriceStatus(product)}
                      colours={product.colours}
                      sizes={product.sizes}
                    />
                  </Reveal>
                );
              }
              return (
                <Reveal key={product.slug} delay={i * 0.04}>
                  <Link id={product.slug} href={productHref} className="group flex h-full scroll-mt-28 flex-col overflow-hidden rounded-2xl bg-white">
                    <div className="relative aspect-[4/5] w-full overflow-hidden bg-canvas">
                      <ProductImage
                        src={cover?.url ?? null}
                        alt={product.name}
                        sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
                        priority={i < 4}
                        className="object-cover transition-transform duration-700 ease-[var(--ease-premium)] group-hover:scale-105"
                      />
                    </div>
                    <div className="flex flex-1 flex-col p-4">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted">
                        {product.brandName}
                      </p>
                      <h3 className="mt-1 line-clamp-2 h-[2.5rem] font-display text-sm font-semibold leading-snug text-ink-900">
                        {product.name}
                      </h3>
                      <div className="mt-auto pt-2">
                        {displayPrice !== null && (
                          <p className="text-sm font-semibold text-ink-900">
                            From ${displayPrice.toFixed(2)}
                            <span className="font-normal text-muted"> / {priceUnitLabel(product)}</span>
                          </p>
                        )}
                        <span className="group/cta mt-3 inline-flex items-center justify-center gap-2 rounded-full bg-ink-950 px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-200 ease-[var(--ease-premium)] hover:bg-maple-gradient hover:text-ink-950">
                          View Item
                          <ArrowRight className="size-3.5 transition-transform duration-200 ease-[var(--ease-premium)] group-hover/cta:translate-x-0.5" weight="bold" />
                        </span>
                      </div>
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
