import { test } from "node:test";
import assert from "node:assert/strict";
import { searchCatalogue } from "./searchCatalogue.ts";

// Round 5C journey 39 acceptance tests -- the exact realistic search terms the directive named,
// run against the REAL catalogue (searchCatalogue reads SHOP_PRODUCTS directly), not fixtures.
// Each assertion only requires the search to surface AT LEAST ONE real, correctly-typed result
// whose name/category genuinely relates to the term -- never a fabricated expectation about which
// specific SKU wins, since the live catalogue can change.

function names(query: string, limit = 20) {
  return searchCatalogue(query, { limit }).products.map((p) => p.name);
}

test("mug / mugs / coffee mug all surface real drinkware mugs", () => {
  for (const q of ["mug", "mugs", "coffee mug"]) {
    const results = names(q);
    assert.ok(results.length > 0, `expected results for "${q}"`);
    assert.ok(
      results.some((n) => /mug/i.test(n)),
      `expected a mug product for "${q}", got: ${results.slice(0, 5).join(", ")}`,
    );
  }
});

test("hoodie finds real hoodie/sweatshirt products", () => {
  const results = names("hoodie");
  assert.ok(results.some((n) => /hoodie/i.test(n)), `got: ${results.slice(0, 5).join(", ")}`);
});

test("gildan (a brand, not a product name) finds real Gildan products", () => {
  const response = searchCatalogue("gildan", { limit: 20 });
  assert.ok(response.products.length > 0);
  assert.ok(response.products.some((p) => p.brandName === "Gildan"), `got brands: ${response.products.map((p) => p.brandName).join(", ")}`);
});

test("t-shirt, tshirt and the plural tshirts all match the same real products", () => {
  for (const q of ["t-shirt", "tshirt", "tshirts", "t shirt"]) {
    const results = names(q);
    assert.ok(
      results.some((n) => /t-?shirt/i.test(n)),
      `expected a t-shirt product for "${q}", got: ${results.slice(0, 5).join(", ")}`,
    );
  }
});

test("tote bag finds real bag products", () => {
  const results = names("tote bag");
  assert.ok(results.some((n) => /tote/i.test(n)), `got: ${results.slice(0, 5).join(", ")}`);
});

test("tumbler finds real tumbler products", () => {
  const results = names("tumbler");
  assert.ok(results.some((n) => /tumbler/i.test(n)), `got: ${results.slice(0, 5).join(", ")}`);
});

test("passport holder finds the real engravable passport holder", () => {
  const results = names("passport holder");
  assert.ok(results.some((n) => /passport/i.test(n)), `got: ${results.slice(0, 5).join(", ")}`);
});

test("engraving surfaces the Personalized Engraving category", () => {
  const response = searchCatalogue("engraving");
  assert.ok(
    response.categories.some((c) => c.categoryName === "Personalized Engraving") || response.products.some((p) => p.categoryName === "Personalized Engraving"),
    `got categories: ${response.categories.map((c) => c.categoryName).join(", ")}`,
  );
});

test("canvas prints finds the real Wall Arts canvas print product", () => {
  const results = names("canvas prints");
  assert.ok(
    results.some((n) => /canvas/i.test(n)) || searchCatalogue("canvas prints").categories.some((c) => c.subcategoryName === "Canvas Prints"),
  );
});

test("business cards finds real business card products or category", () => {
  const response = searchCatalogue("business cards");
  assert.ok(
    response.products.some((p) => /business card/i.test(p.name)) || response.categories.some((c) => /business card/i.test(c.subcategoryName ?? "")),
  );
});

test("personalized gifts surfaces at least one real gift-category suggestion", () => {
  const response = searchCatalogue("personalized gifts");
  assert.ok(response.categories.length > 0 || response.products.length > 0);
  // "gifts" alone (the token that actually matches real subcategory names like "Office gifts")
  // must surface real gift subcategories -- the stronger, unambiguous half of this phrase.
  const giftsOnly = searchCatalogue("gifts");
  assert.ok(
    giftsOnly.categories.some((c) => /gift/i.test(c.subcategoryName ?? c.categoryName)),
    `got: ${giftsOnly.categories.map((c) => c.subcategoryName ?? c.categoryName).join(", ")}`,
  );
});

test("common misspellings still find the right real products (typo tolerance)", () => {
  const cases: [string, RegExp][] = [
    ["hoddie", /hoodie/i],
    ["tshrit", /t-?shirt/i],
    ["tumblr", /tumbler/i],
    ["gildn", /gildan/i],
  ];
  for (const [typo, expectedPattern] of cases) {
    const response = searchCatalogue(typo);
    const matchesName = response.products.some((p) => expectedPattern.test(p.name));
    const matchesBrand = response.products.some((p) => p.brandName && expectedPattern.test(p.brandName));
    assert.ok(matchesName || matchesBrand, `typo "${typo}" expected to match ${expectedPattern}, got: ${response.products.slice(0, 5).map((p) => p.name).join(", ")}`);
  }
});

test("partial matching: a single real word surfaces results even inside a longer, unmatched phrase", () => {
  // "zzqx" has no real catalogue hits, but combined with "mug" the phrase must still degrade
  // gracefully to the real mug results rather than returning nothing.
  const nonsenseAlone = searchCatalogue("zzqx");
  assert.equal(nonsenseAlone.products.length, 0, "sanity check: 'zzqx' alone has no real catalogue hits today");
  const combined = searchCatalogue("zzqx mug");
  assert.ok(combined.products.length > 0, "a phrase with one real token must still return results");
  assert.ok(combined.products.some((p) => /mug/i.test(p.name)));
});

test("an empty or whitespace-only query returns no results, never the whole catalogue", () => {
  assert.deepEqual(searchCatalogue("").products, []);
  assert.deepEqual(searchCatalogue("   ").products, []);
});

test("a nonsense query returns zero results, not false positives", () => {
  const response = searchCatalogue("xyzzyxqqqqqqq123");
  assert.equal(response.products.length, 0);
  assert.equal(response.categories.length, 0);
});

// Round 5C: caught by a real CI run of the Journey 39 e2e test (not found locally) -- a nonsense
// query that happens to CONTAIN a short real catalogue word as a coincidental substring ("non" is
// embedded in "nonexistent") was falsely matching every "Non-Woven"/"Non-Iron" product, because
// queryToken.includes(targetToken) had no bound on how much longer an arbitrary customer-typed
// string can be than the real word it coincidentally contains.
test("a nonsense query containing a short real word as a coincidental substring still returns zero results", () => {
  const response = searchCatalogue("xyzzyxnonexistentquery123");
  assert.equal(response.products.length, 0, `expected zero results, got: ${response.products.map((p) => p.name).join(", ")}`);
  assert.equal(response.categories.length, 0);
});

test("a query that happens to start with a real short word, followed by garbage, still returns zero results", () => {
  // The other half of the same risk class: "nonexistentquery123xyz".startsWith("non") is also
  // coincidentally true, via the startsWith direction rather than includes -- confirms both
  // directions are fixed, not just the one the CI run happened to catch.
  const response = searchCatalogue("nonexistentquery123xyz");
  assert.equal(response.products.length, 0, `expected zero results, got: ${response.products.map((p) => p.name).join(", ")}`);
});

test("results never expose a wholesale/supplier field -- only the documented display shape", () => {
  const response = searchCatalogue("mug");
  for (const p of response.products) {
    const keys = Object.keys(p);
    for (const k of keys) {
      assert.ok(
        !/wholesale|supplier|cost|margin/i.test(k),
        `search result exposed a field that looks like internal pricing data: ${k}`,
      );
    }
  }
});

test("limit truncates the returned products but totalMatches reports the real total", () => {
  const limited = searchCatalogue("t-shirt", { limit: 3 });
  assert.ok(limited.products.length <= 3);
  assert.ok(limited.totalMatches >= limited.products.length);
  // "t-shirt" genuinely matches far more than 3 real products in this catalogue today.
  assert.ok(limited.totalMatches > 3);
});
