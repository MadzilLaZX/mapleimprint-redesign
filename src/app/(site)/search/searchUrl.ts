export type SearchSort = "relevance" | "price-asc" | "price-desc";

export type SearchPageParams = {
  q?: string;
  category?: string;
  sort?: string;
};

export function parseSearchSort(value: string | undefined): SearchSort {
  return value === "price-asc" || value === "price-desc" ? value : "relevance";
}

/** Same pattern as shopQuery.ts's buildShopUrl -- one place the /search query-string shape lives,
 *  so the search box form, filter chips, and sort chips can never drift into different param
 *  names. Changing category/sort never needs to reset a page number (this page has none). */
export function buildSearchUrl(current: SearchPageParams, overrides: Partial<SearchPageParams>): string {
  const next: SearchPageParams = { ...current, ...overrides };
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.category) params.set("category", next.category);
  if (next.sort && next.sort !== "relevance") params.set("sort", next.sort);
  const qs = params.toString();
  return qs ? `/search?${qs}` : "/search";
}
