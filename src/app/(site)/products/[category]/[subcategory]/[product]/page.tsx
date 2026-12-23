import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { Reveal } from "@/components/ui/Reveal";
import { FinalCTA } from "@/components/home/FinalCTA";
import { PRODUCT_CATEGORIES } from "@/lib/constants";
import { PRODUCTS, getProduct, subcategorySlugify } from "@/lib/products";
import { ProductDetail } from "@/components/products/ProductDetail";
import { calculateCustomizePrice } from "@/lib/studio/pricing";
import { buildProductJsonLd } from "@/lib/productJsonLd";
import { buildBreadcrumbJsonLd } from "@/components/ui/Breadcrumbs";
import { SITE_URL } from "@/lib/constants";

export function generateStaticParams() {
  // Drafts are excluded here (not just from the public filter functions) so Next never
  // statically pre-builds a page for them in the first place — the runtime notFound() check
  // below is the real enforcement, this just avoids wasted build work for pages that would
  // immediately 404 anyway.
  return PRODUCTS.filter((p) => p.status !== "draft").map((p) => ({
    category: p.categorySlug,
    subcategory: p.subcategorySlug,
    product: p.slug,
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string; subcategory: string; product: string }>;
}): Promise<Metadata> {
  const { category, subcategory, product } = await params;
  const p = getProduct(category, subcategory, product);
  if (!p || p.status === "draft") return {};
  const title = `${p.name} — ${p.brandName}`;
  const description = p.description
    ? p.description.replace(/\s+/g, " ").trim().slice(0, 155)
    : `${p.name} from Maple Imprint, custom decorated.`;
  const canonicalPath = `/products/${p.categorySlug}/${p.subcategorySlug}/${p.slug}`;
  const primaryImage = p.images[0]?.url;
  return {
    title,
    description,
    alternates: { canonical: canonicalPath },
    openGraph: {
      title,
      description,
      url: canonicalPath,
      // Falls back to the site-wide default OG image (layout.tsx) when this product has none --
      // never fabricates a photo, same rule as the catalogue image audit this round.
      ...(primaryImage ? { images: [{ url: primaryImage, alt: p.name }] } : {}),
    },
  };
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ category: string; subcategory: string; product: string }>;
}) {
  const { category, subcategory, product } = await params;
  const p = getProduct(category, subcategory, product);
  // Draft products aren't publicly orderable yet (pending sample approval, material verification
  // and pricing review) — their own detail URL must 404 like any other nonexistent product, not
  // silently render, even though getProduct() itself still resolves them (checkout's
  // priceCartItem.ts uses the same lookup and has no reason to special-case drafts there).
  if (!p || p.status === "draft") notFound();

  const cat = PRODUCT_CATEGORIES.find((c) => c.slug === p.categorySlug);
  const categoryName = cat?.name ?? p.categorySlug;
  const subcategoryName = cat?.subcategories.find((s) => subcategorySlugify(s) === p.subcategorySlug) ?? p.subcategorySlug;
  const canonicalPath = `/products/${p.categorySlug}/${p.subcategorySlug}/${p.slug}`;
  const productJsonLd = buildProductJsonLd(p, canonicalPath);
  const breadcrumbs = [
    { name: "Products", href: "/products" },
    { name: categoryName, href: `/products/${p.categorySlug}` },
    { name: subcategoryName, href: `/products/${p.categorySlug}/${p.subcategorySlug}` },
    { name: p.name },
  ];
  const breadcrumbJsonLd = buildBreadcrumbJsonLd(breadcrumbs, SITE_URL);

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(productJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      <PageHeader
        eyebrow={`${p.brandName} · ${p.subcategorySlug.replace(/-/g, " ")}`}
        title={p.name}
        breadcrumbs={breadcrumbs}
      />

      {/* Not wrapped in Reveal — this is the primary above-the-fold content, not a scroll-in
          marketing section. Reveal's viewport threshold (30% of the element visible) assumed
          short content; a real product configurator (especially banners/cards/flyers with many
          real options) can be taller than the viewport, which left it stuck at opacity:0 until
          the customer scrolled. */}
      <Section tone="canvas">
        <ProductDetail product={p} categoryName={categoryName} />
      </Section>

      {/* Price-listed print products show their own tier table in PriceListConfigurator. */}
      {p.priceTiers && p.houseProductKind !== "price-list" && (
        <Section tone="white">
          <Container className="max-w-2xl">
            <Reveal>
              <h2 className="font-display text-2xl font-semibold text-ink-900 md:text-3xl">
                Pricing by quantity
              </h2>
              <p className="mt-2 text-sm text-muted">
                Blank garment, one print location and the one-time design/setup fee, blended per
                unit. Buy more, pay less per piece — the flat design fee matters less as quantity
                grows.
              </p>
            </Reveal>
            <Reveal delay={0.06} className="mt-6 overflow-hidden rounded-2xl bg-canvas">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-ink-950/10">
                    <th className="px-5 py-3 font-semibold text-ink-900">Quantity</th>
                    <th className="px-5 py-3 font-semibold text-ink-900">Price per unit</th>
                  </tr>
                </thead>
                <tbody>
                  {p.priceTiers.map((tier) => {
                    // Same calculateCustomizePrice() the product panel/Studio/Review/cart all
                    // use — never the raw chart tier alone, which is missing the design fee.
                    const breakdown = calculateCustomizePrice(p, tier.minQty, 1);
                    if (!breakdown) return null;
                    return (
                      <tr key={tier.minQty} className="border-b border-ink-950/5 last:border-0">
                        <td className="px-5 py-3 text-ink-900">
                          {tier.maxQty ? `${tier.minQty}–${tier.maxQty}` : `${tier.minQty}+`}
                        </td>
                        <td className="px-5 py-3 font-semibold text-ink-900">
                          ${(breakdown.total / tier.minQty).toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Reveal>
          </Container>
        </Section>
      )}

      <FinalCTA showStartDesigning={false} />
    </>
  );
}
