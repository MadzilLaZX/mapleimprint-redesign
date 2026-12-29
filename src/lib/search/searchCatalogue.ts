import { SHOP_PRODUCTS, type ShopProduct } from "@/lib/shopProducts";
import { PRODUCT_CATEGORIES } from "@/lib/constants";
import { slugify } from "@/lib/slugify";

/**
 * Round 5C journey 39: Maple Imprint's global product search. Distinct from shopQuery.ts's own
 * `searchProducts()` -- that one is a bare substring filter scoped to refining the /shop grid a
 * customer is already browsing; this is the richer engine behind the header's search box and the
 * dedicated /search results page, usable from any page, with typo tolerance, plural/singular
 * matching and cross-field (name/brand/category) relevance ranking.
 *
 * Reads only SHOP_PRODUCTS (never the raw catalogue or any supplier/wholesale field) -- that type
 * already carries nothing but customer-facing display data (name, retail price via
 * catalogueDisplayPrice(), colours/sizes, a thumbnail URL), computed once at module load and
 * reused for every search, so no per-request cost beyond scoring ~2,000 short records in memory
 * (sub-millisecond) -- never shipped to the browser as a bulk payload; only the matched, already-
 * small result list crosses the network.
 */

// Deliberately the same shape as ShopProduct (not a hand-picked subset) -- so a result can be
// handed straight to the existing <ProductCard>/<CompactProductCard> with zero new UI and zero
// drift risk if ShopProduct ever grows a field those cards start relying on.
export type SearchResult = ShopProduct;

export interface CategorySuggestion {
  categorySlug: string;
  categoryName: string;
  subcategorySlug: string | null;
  subcategoryName: string | null;
  href: string;
}

export interface SearchResponse {
  query: string;
  products: SearchResult[];
  categories: CategorySuggestion[];
  /** Total products that matched at all, before any `limit` truncation -- lets the UI say
   *  "showing 8 of 23 results" honestly rather than implying 8 is the whole count. */
  totalMatches: number;
}

// --- Text normalization -----------------------------------------------------------------------

/** Lowercases, strips accents, and collapses every run of non-alphanumeric characters (hyphens,
 *  punctuation, extra whitespace) into a single space -- "T-Shirt" and "T shirt" normalize
 *  identically, and so does a trailing "'s" or stray punctuation a customer might type. */
function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Same as normalize() but with spaces removed entirely too -- "T-Shirt" and "Tshirt" (no space,
 *  no hyphen) both become "tshirt", matching the exact spelling in the acceptance tests. */
function compact(s: string): string {
  return normalize(s).replace(/\s+/g, "");
}

function tokens(s: string): string[] {
  return normalize(s).split(" ").filter(Boolean);
}

/** Deliberately minimal English stemmer -- strips one trailing "s" (never "ss") from words over
 *  3 characters. Covers every real plural/singular pair this catalogue actually needs ("mug" /
 *  "mugs", "tshirt" / "tshirts", "hoodie" / "hoodies") without the false positives a fuller
 *  stemmer risks on short words ("gas", "bus"). */
function stem(token: string): string {
  if (token.length > 3 && token.endsWith("s") && !token.endsWith("ss")) return token.slice(0, -1);
  return token;
}

/** Classic edit-distance DP, bounded to short tokens (product names/brands are a handful of
 *  characters) -- real typo tolerance for the acceptance tests' "common misspellings" case,
 *  without pulling in a fuzzy-search dependency for what's a well-understood, small algorithm. */
/** Optimal string alignment distance -- plain Levenshtein plus a same-cost adjacent-transposition
 *  move, so a common typing slip like "tshrit" for "tshirt" (swapped letters) costs 1, not 2. */
function damerauLevenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const rows: number[][] = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(row[j - 1] + 1, rows[i - 1][j] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        value = Math.min(value, rows[i - 2][j - 2] + 1);
      }
      row.push(value);
    }
    rows.push(row);
  }
  return rows[a.length][b.length];
}

/** How well one query token matches one target token -- a single symmetric scale callers combine
 *  across every token in a (possibly multi-word) field and every token in the query. */
function tokenMatchScore(queryToken: string, targetToken: string): number {
  if (queryToken.length === 0 || targetToken.length === 0) return 0;
  if (queryToken === targetToken) return 100;
  const qs = stem(queryToken);
  const ts = stem(targetToken);
  if (qs === ts) return 90;
  // A 1-2 character token is almost always a hyphen-split artifact ("C-SPUN" -> "c", "spun";
  // "Q-Tees" -> "q", "tees") or a bare size/dimension ("12\" Beanie" -> "12"), never a meaningful
  // search term on its own -- without this guard, EVERY query starting with that letter/digits
  // trivially "starts with" or "contains" it (confirmed bugs: "coffee".startsWith("c") is true,
  // and "xyzzyxqqqqqqq123".includes("12") is true), silently matching unrelated products. Both
  // tokens need at least 3 characters before prefix/substring matching is meaningful.
  if (queryToken.length >= 3 && targetToken.length >= 3) {
    // Deliberately only ONE direction each for prefix/substring: does the real, bounded catalogue
    // word (targetToken) start with or contain the query? X.startsWith(Y)/X.includes(Y) can only
    // be true when Y.length <= X.length, so this is naturally bounded by how long real product/
    // brand/category text actually is -- a customer's partial, prefix-typed query safely narrows
    // down to real words. The REVERSE direction (does the arbitrary, unbounded query start with
    // or contain a short real word?) has no such bound and is NOT safe: two real bugs this caught
    // confirmed it -- "coffee".startsWith("c") and "xyzzyxnonexistentquery123".includes("non") are
    // both true purely by coincidence, falsely matching unrelated products against nonsense input.
    // No acceptance-list term actually needs that direction (every real multi-word term, e.g.
    // "Tote bag"/"Coffee mug", already matches via its own separate, real tokens).
    if (targetToken.startsWith(queryToken)) return 70;
    if (targetToken.includes(queryToken)) return 50;
  }
  // Typo tolerance: only for tokens long enough that a small edit distance is still meaningfully
  // "the same word" rather than a coincidental near-match of two short, unrelated words.
  if (queryToken.length >= 4) {
    const maxDistance = queryToken.length >= 8 ? 2 : 1;
    if (damerauLevenshtein(qs, ts) <= maxDistance) return 60;
  }
  return 0;
}

/** Best match between one query token and every token of a (possibly multi-word) field, plus a
 *  bonus for a compact (no-spaces) exact/prefix match -- catches "tshirt" against "T-Shirt" as a
 *  single unit, not just via its individual tokens "t" and "shirt". */
function fieldMatchScore(queryToken: string, field: string): number {
  const compactField = compact(field);
  // An empty field (e.g. a house product's `brandName ?? ""`) must never match -- without this,
  // `queryToken.startsWith("")` is true for EVERY query (a real bug this caught: every house
  // product with no brand silently scored ~50 against any query at all, including nonsense).
  if (compactField.length === 0 || queryToken.length === 0) return 0;

  const fieldTokens = tokens(field);
  let best = 0;
  for (const ft of fieldTokens) best = Math.max(best, tokenMatchScore(queryToken, ft));
  // Also try each pair of ADJACENT tokens joined together ("t" + "shirt" -> "tshirt"), so a typo
  // of a compound word that the normalizer's hyphen-split broke apart ("T-Shirt" -> "t", "shirt")
  // can still be found under the same typo tolerance a single real token gets -- "tshrit" has no
  // individual token to compare against otherwise, since neither "t" nor "shirt" alone resembles it.
  for (let i = 0; i < fieldTokens.length - 1; i++) {
    best = Math.max(best, tokenMatchScore(queryToken, fieldTokens[i] + fieldTokens[i + 1]));
  }
  if (compactField === queryToken) {
    best = Math.max(best, 100);
  } else if (queryToken.length >= 3) {
    // Same short-token guard as tokenMatchScore: a 1-2 character query would otherwise match the
    // compact form of nearly any field via a trivial startsWith/includes.
    if (compactField.startsWith(queryToken) || queryToken.startsWith(compactField)) best = Math.max(best, 75);
    else if (compactField.includes(queryToken)) best = Math.max(best, 55);
    // Transposition-tolerant typo check at the whole-field level -- catches e.g. "tshrit" against
    // the compact form "tshirt" (a letter swap), which per-token matching misses when the field is
    // itself multi-word ("T-Shirt" tokenizes to "t"/"shirt", neither resembling "tshrit" alone).
    else if (queryToken.length >= 4 && Math.abs(compactField.length - queryToken.length) <= 2) {
      const maxDistance = queryToken.length >= 8 ? 2 : 1;
      if (damerauLevenshtein(compactField, queryToken) <= maxDistance) best = Math.max(best, 65);
    }
  }
  return best;
}

interface WeightedField {
  value: string;
  weight: number;
}

/** Sums each query token's best score across all fields (weighted), then applies a bonus the
 *  closer the query comes to matching EVERY token -- so a full match ranks above a partial one,
 *  while a partial match ("coffee mug" against a product with no "coffee" anywhere) still scores
 *  above zero and is still returned, per the "partial matching" requirement. */
function documentScore(queryTokens: string[], fields: WeightedField[]): number {
  if (queryTokens.length === 0) return 0;
  let total = 0;
  let matchedCount = 0;
  for (const qt of queryTokens) {
    let best = 0;
    for (const field of fields) {
      if (!field.value) continue;
      best = Math.max(best, fieldMatchScore(qt, field.value) * field.weight);
    }
    total += best;
    if (best > 0) matchedCount += 1;
  }
  const completeness = matchedCount / queryTokens.length;
  return total * (0.5 + 0.5 * completeness);
}

const PRODUCT_LIMIT_DEFAULT = 50;

export function searchCatalogue(query: string, opts: { limit?: number } = {}): SearchResponse {
  const limit = opts.limit ?? PRODUCT_LIMIT_DEFAULT;
  const queryTokens = tokens(query);

  if (queryTokens.length === 0) {
    return { query, products: [], categories: [], totalMatches: 0 };
  }

  const scored: { product: ShopProduct; score: number }[] = [];
  for (const product of SHOP_PRODUCTS) {
    const score = documentScore(queryTokens, [
      { value: product.name, weight: 1 },
      { value: product.brandName ?? "", weight: 0.65 },
      { value: product.categoryName, weight: 0.4 },
      { value: product.subcategoryName, weight: 0.55 },
    ]);
    if (score > 0) scored.push({ product, score });
  }
  scored.sort((a, b) => b.score - a.score);

  const products: SearchResult[] = scored.slice(0, limit).map(({ product }) => product);

  const categoryScored: { suggestion: CategorySuggestion; score: number }[] = [];
  for (const cat of PRODUCT_CATEGORIES) {
    const catScore = documentScore(queryTokens, [{ value: cat.name, weight: 1 }]);
    if (catScore > 0) {
      categoryScored.push({
        suggestion: { categorySlug: cat.slug, categoryName: cat.name, subcategorySlug: null, subcategoryName: null, href: `/products/${cat.slug}` },
        score: catScore,
      });
    }
    for (const sub of cat.subcategories) {
      const subSlug = slugify(sub);
      const subScore = documentScore(queryTokens, [
        { value: sub, weight: 1 },
        { value: cat.name, weight: 0.3 },
      ]);
      if (subScore > 0) {
        categoryScored.push({
          suggestion: { categorySlug: cat.slug, categoryName: cat.name, subcategorySlug: subSlug, subcategoryName: sub, href: `/products/${cat.slug}/${subSlug}` },
          score: subScore,
        });
      }
    }
  }
  categoryScored.sort((a, b) => b.score - a.score);
  const categories = categoryScored.slice(0, 5).map((c) => c.suggestion);

  return { query, products, categories, totalMatches: scored.length };
}
