import type { Metadata } from "next";
import Link from "next/link";
import { MagnifyingGlass } from "@phosphor-icons/react/dist/ssr";
import { PageHeader } from "@/components/ui/PageHeader";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";
import { ShopGrid } from "@/components/shop/ShopGrid";
import { searchCatalogue } from "@/lib/search/searchCatalogue";
import { partitionByPriceStatus } from "@/lib/shopQuery";
import { SearchFilters } from "./SearchFilters";
import { parseSearchSort, type SearchPageParams } from "./searchUrl";

const RESULTS_LIMIT = 60;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<SearchPageParams>;
}): Promise<Metadata> {
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  return {
    title: q ? `Search results for "${q}"` : "Search",
    description: q
      ? `Products matching "${q}" across Maple Imprint's catalogue.`
      : "Search Maple Imprint's full product catalogue.",
    // A search results page is a view over the live catalogue, not durable content of its own --
    // never worth indexing (same reasoning /shop applies to its own ?q= view).
    robots: { index: false, follow: true },
  };
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<SearchPageParams>;
}) {
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const sort = parseSearchSort(params.sort);

  const response = q ? searchCatalogue(q, { limit: RESULTS_LIMIT }) : { query: "", products: [], categories: [], totalMatches: 0 };

  const categoryCounts = Array.from(
    response.products.reduce((map, p) => {
      const existing = map.get(p.categorySlug);
      map.set(p.categorySlug, { slug: p.categorySlug, name: p.categoryName, count: (existing?.count ?? 0) + 1 });
      return map;
    }, new Map<string, { slug: string; name: string; count: number }>()).values(),
  ).sort((a, b) => b.count - a.count);

  const filtered = params.category ? response.products.filter((p) => p.categorySlug === params.category) : response.products;

  const { priced, quoteRequired, pricePending } = partitionByPriceStatus(filtered, (p) => p.priceStatus);
  let sortedPriced = priced;
  if (sort === "price-asc" || sort === "price-desc") {
    const direction = sort === "price-asc" ? 1 : -1;
    sortedPriced = [...priced].sort((a, b) => (a.startingPrice! - b.startingPrice!) * direction);
  }
  const results = [...sortedPriced, ...quoteRequired, ...pricePending];

  return (
    <>
      <PageHeader
        eyebrow="Search"
        title={q ? `Results for "${q}"` : "Search Maple Imprint"}
        description={
          q
            ? undefined
            : "Find a product by name, brand, category, or keyword -- mugs, hoodies, business cards, personalized gifts, and everything else in our catalogue."
        }
      />
      <Section tone="canvas">
        <form action="/search" method="GET" role="search" className="flex w-full max-w-xl gap-2">
          <label htmlFor="search-page-input" className="sr-only">
            Search products
          </label>
          <div className="relative flex-1">
            <MagnifyingGlass className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted" />
            <input
              id="search-page-input"
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Search for mugs, hoodies, business cards..."
              className="w-full rounded-full border border-sand bg-white py-2.5 pr-4 pl-10 text-sm text-ink-900 outline-none focus-visible:border-ink-950/40"
            />
          </div>
          <button
            type="submit"
            className="rounded-full bg-ink-950 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-maple-gradient hover:text-ink-950"
          >
            Search
          </button>
        </form>

        {!q ? (
          <Container className="mt-10 px-0 text-center">
            <p className="text-sm text-muted">Try searching for a product, brand, or category.</p>
          </Container>
        ) : results.length === 0 ? (
          <Container className="mt-10 px-0">
            <div className="rounded-2xl bg-white p-10 text-center" role="status">
              <p className="font-display text-lg font-semibold text-ink-900">
                No results for &ldquo;{q}&rdquo;
              </p>
              <p className="mx-auto mt-2 max-w-md text-sm text-muted">
                Check the spelling, try a more general term, or browse a category below.
              </p>
              {response.categories.length > 0 ? (
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {response.categories.map((c) => (
                    <Link
                      key={c.href}
                      href={c.href}
                      className="rounded-full border border-sand bg-white px-4 py-2 text-sm font-medium text-ink-900/80 hover:border-ink-950/25"
                    >
                      {c.subcategoryName ?? c.categoryName}
                    </Link>
                  ))}
                </div>
              ) : (
                <Link
                  href="/shop"
                  className="mt-5 inline-flex items-center justify-center rounded-full bg-maple-gradient px-5 py-2.5 text-sm font-semibold text-ink-950"
                >
                  Browse all products
                </Link>
              )}
            </div>
          </Container>
        ) : (
          <>
            <Container className="mt-8 px-0">
              <SearchFilters params={params} sort={sort} categoryCounts={categoryCounts} />
            </Container>
            <Container className="mt-6 px-0">
              <p className="text-sm text-muted">
                {response.totalMatches} result{response.totalMatches === 1 ? "" : "s"}
                {results.length < response.totalMatches ? ` (showing top ${results.length})` : ""}
                {params.category ? " in this category" : ""}
              </p>
            </Container>
            <ShopGrid products={results} gridKey={`${q}-${params.category ?? "all"}-${sort}`} />

            {response.categories.length > 0 && (
              <Container className="mt-10 px-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">Related categories</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {response.categories.map((c) => (
                    <Link
                      key={c.href}
                      href={c.href}
                      className="rounded-full border border-sand bg-white px-4 py-2 text-sm font-medium text-ink-900/80 hover:border-ink-950/25"
                    >
                      {c.subcategoryName ?? c.categoryName}
                    </Link>
                  ))}
                </div>
              </Container>
            )}
          </>
        )}

        {q && (
          <p className="sr-only" aria-live="polite">
            {response.totalMatches} results found for {q}
          </p>
        )}
      </Section>
    </>
  );
}
