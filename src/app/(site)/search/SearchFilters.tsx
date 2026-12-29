import Link from "next/link";
import { cn } from "@/lib/cn";
import { buildSearchUrl, type SearchSort, type SearchPageParams } from "./searchUrl";

const SEARCH_SORTS: { value: SearchSort; label: string }[] = [
  { value: "relevance", label: "Most relevant" },
  { value: "price-asc", label: "Price: low to high" },
  { value: "price-desc", label: "Price: high to low" },
];

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={cn(
        "whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
        active
          ? "border-transparent bg-ink-950 text-white"
          : "border-sand bg-white text-ink-900/70 hover:border-ink-950/25",
      )}
    >
      {children}
    </Link>
  );
}

/** Category chips are scoped to categories actually present in this query's results -- showing
 *  the whole catalogue's categories (most with zero matches for a specific search) would be a
 *  worse refinement tool than a plain, honest list of "here's what you can narrow down to." */
export function SearchFilters({
  params,
  sort,
  categoryCounts,
}: {
  params: SearchPageParams;
  sort: SearchSort;
  categoryCounts: { slug: string; name: string; count: number }[];
}) {
  if (categoryCounts.length === 0) return null;

  return (
    <div className="flex flex-col gap-3">
      {categoryCounts.length > 1 && (
        <div className="flex flex-wrap gap-2">
          <Chip href={buildSearchUrl(params, { category: undefined })} active={!params.category}>
            All categories
          </Chip>
          {categoryCounts.map((c) => (
            <Chip key={c.slug} href={buildSearchUrl(params, { category: c.slug })} active={params.category === c.slug}>
              {c.name} ({c.count})
            </Chip>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted">Sort</span>
        {SEARCH_SORTS.map((s) => (
          <Chip key={s.value} href={buildSearchUrl(params, { sort: s.value === "relevance" ? undefined : s.value })} active={sort === s.value}>
            {s.label}
          </Chip>
        ))}
      </div>
    </div>
  );
}
