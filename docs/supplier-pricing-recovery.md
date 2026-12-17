# Supplier pricing recovery: investigation, root cause, and resync workflow

Written after reconciling the "546 missing prices" figure and tracing the real supplier pipeline
end to end. No database write, migration, or live supplier call was made in this investigation —
everything below is read-only code/git-history tracing plus two read-only Supabase probes (see
"What was actually checked" at the end).

## 1. Reconciling 546 vs 117 + 432

One consistent population: every entry in `src/lib/products.ts`'s `PRODUCTS` array (1946 total,
38 draft, 1908 active/non-draft).

| Bucket | Count | Definition |
|---|---|---|
| Priced | 1359 | `catalogueDisplayPrice()` resolves a real number |
| quote_required | 117 | A genuine, **permanent** decision — `houseProductKind: "quote-only"`/`"price-list"` (3 products) + bags/aprons/accessories under hats-accessories, which have no print-cost chart at all by catalogue-engine's own design (114 products) |
| price_pending | 432 | A genuine, **currently-unresolved** supplier-data gap |
| **Total unpriced (non-draft)** | **549** | 117 + 432 |

**The "546" was never the total.** It was this engagement's earlier, coarser bucket: "every
unpriced product that isn't an explicit `houseProductKind` quote item" (549 − 3 = 546). The
following round split that 546 further into 114 (reclassified as `quote_required`, since
bags/aprons/accessories can structurally never be priced) + 432 (`price_pending`). 546 and
117+432=549 were answering two different, compatible questions, not contradicting each other — but
reporting only the sub-bucket without the 549 total was a clarity failure on my part. **The correct
total unpriced count, in both rounds, has always been 549.**

## 2. Supplier synchronization records

**Could not inspect live `SupplierSyncJob`/`SupplierVariantOffer` records** — no DATABASE_URL
exists in `catalogue-engine/.env` (only `.env.example`), and a direct read-only probe against the
website's own staging Supabase project (`yqtkfogdcozqrvqblicn`, credentials already in this
environment's `.env.local`) confirmed via `Could not find the table 'public.X' in the schema
cache` for every catalogue-engine table (`MasterProduct`, `SupplierVariantOffer`, `SupplierProduct`,
`ProductVariant`, `MarkupRule`, `SupplierSyncJob`, `Supplier`, `Brand`, `Category`) that
catalogue-engine's schema does **not** live in this project. (A quick head-count-only check
initially suggested otherwise — a false positive from Supabase's `count: "exact", head: true` mode,
corrected by re-testing with a real column select, which is the authoritative result.)
catalogue-engine's own scripts (`verify-staged-pricing.mjs`) reference `NEXT_PUBLIC_SUPABASE_URL`/
`SUPABASE_SERVICE_ROLE_KEY` too, but must mean a **separate** Supabase project used in whatever
session last had real DATABASE_URL/catalogue-engine credentials — not this one.

**What IS known, from git history** (this repo's own commits, not guessed):
- **2026-11-10, 08:00:12–08:29:22 UTC**: a real supplier cost re-sync touched 40,541
  `SupplierVariantOffer` rows (documented in `docs/pricing-reconciliation-2026-11-11.md`, itself
  written by independently re-querying the live database at the time).
- **2026-11-12**: `products.json` was regenerated and promoted, verified byte-for-byte against the
  live database **at that moment** (`verify-staged-pricing.mjs`: 1,769/1,769 exact match).
- **No commit since 2026-11-12** has touched `src/lib/generated/products.json`'s pricing fields.

**Conclusion: the catalogue data is accurate as of 2026-11-12, and is now roughly 5–6 weeks old.**
Inventory/orderability data is far more time-sensitive than wholesale cost — this alone is a
material, non-speculative contributor to the 432 `price_pending` products, independent of whether
any of them were ever genuinely out of stock.

## 3. Is "zero orderable offers" real stock, stale data, an incomplete feed, or missing credentials?

Not a single, uniform answer — the evidence points to at least two distinct, genuine
contributors, by supplier:

- **Missing credentials / incomplete feed: ruled out for both suppliers.** Every one of the 432
  `price_pending` products has real `ProductVariant` rows (created once, permanently, only at
  promotion time from a non-empty `supplierProduct.variantOffers` list — see
  `catalogue-engine/src/catalogue/promote.ts`). A product with no offers at all would have **zero**
  variants, not hundreds (Bella+Canvas's own affected products carry up to 590 real colour/size
  variants). These products were genuinely, successfully imported with real supplier offer data at
  some point — this is not a feed or credential failure.
- **S&S Activewear (Bella+Canvas: 52 products, 0 priced):** `isOrderable` is computed from
  `warehouses.some(w => !w.closeout && w.qty > 0)` — `closeout` is a confirmed-live, S&S-documented
  field (this connector's own header: "every field name... confirmed by calling the live API
  directly"). An entire brand showing 0% priced is most consistent with **staleness** (5–6 weeks
  since the snapshot) compounding a **genuine, real** simultaneous stock/closeout event across the
  brand at sync time — not a code defect.
- **SanMar (ATC: 52, Coal Harbour: 68 — together the two single largest contributors):** found a
  genuine, **unverified** heuristic while re-reading `SanMarConnector.ts`: `isDiscontinued =
  Boolean(row.discountCode && row.discountCode.trim() !== '')`. Every OTHER field in this file
  carries an explicit "(a) CONFIRMED LIVE" provenance tag; this specific mapping does not. If
  SanMar's `discountCode` actually represents an ordinary clearance/markdown reason (common
  wholesale terminology) rather than "permanently discontinued, never sellable again," this logic
  would be **incorrectly** marking still-orderable, on-sale inventory as non-orderable — a real,
  specific, falsifiable candidate explanation distinct from "the whole brand is out of stock."
  **Not fixed this round** — per "fix confirmed importer defects," this is not confirmed (I have no
  way to check SanMar's real documentation or live data), only a well-evidenced hypothesis for
  whoever next has real SanMar API/account access to check directly: query a handful of SanMar
  SKUs with a non-empty `discountCode`, and see whether their `price`/`salePrice` fields look like
  "still for sale, just marked down" rather than "withdrawn."

## 4. Should pricing stay visible at zero inventory?

**Recommendation, not implemented — this is a product/business decision, not a technical one.**

Showing a price while blocking purchase of a specific unavailable variant is a standard, safe
ecommerce pattern (customer sees "From $X, temporarily out of stock" rather than "Price
unavailable"). Two real prerequisites before this could be built safely, found while evaluating it:

1. **catalogue-engine's export would need to change its own cost-selection rule** —
   `cheapestOrderableOffer()` only ever considers `isOrderable: true` offers; pricing a
   currently-non-orderable product would mean falling back to the last-known cost from a
   non-orderable offer, a real change to the pricing engine's semantics (not the margin formula
   itself, but which cost feeds it) — needs live DB access to implement and verify, which this
   environment doesn't have.
2. **Checkout has no per-variant stock check today.** Confirmed by reading
   `priceCartItem.ts`/`ProductCustomizer.tsx`: pricing eligibility is entirely product-level
   (`blankUnitPrice(product) !== null`); there is a dormant, never-populated
   `availabilityNotice` state in `ProductCustomizer.tsx` but nothing currently sets it. Showing a
   price for an out-of-stock variant without also building real checkout-time availability
   enforcement would let a customer pay for something that can't actually be fulfilled — the exact
   risk this task explicitly asked me to guard against.

**My recommendation if you want this**: build it in that order — (1) is useless without (2), and
(2) is the safer, more self-contained piece to build first regardless. I have not started either
without your go-ahead, since both are real feature work, not a bug fix.

## 5. Safe staging resync workflow (prepared, not executed)

Confirmed safe/idempotent by reading the scripts (no code defect found in the import pipeline
itself — see §3's one *unconfirmed* heuristic, which is the only candidate, and deliberately not
touched without evidence):

- `import-ss-catalogue.mjs` upserts by `supplierProductId` — safe to re-run, resumes if
  interrupted. Has a known, already-mitigated operational risk: a recurring silent-hang (process
  alive, DB writes stop, no error) — `scripts/watchdog-import.sh` already exists specifically to
  detect and auto-restart past this; use it, don't run the import script directly for a real
  resync.
- `import-sanmar-catalogue.mjs` — SanMar's Bulk Data API is rate-limited to **once per calendar
  day per account** (confirmed live, documented in the connector's own header) — the connector
  already disk-caches by date (`'.cache/sanmar-bulkdata-<date>.json'`) so re-running the same day
  reuses the cache rather than re-calling. Plan any resync day around this constraint.
- Promotion path (`verify-staged-pricing.mjs` → review → promote) is already documented in
  `docs/catalog-replacement-procedure-2026-11-11.md` and was used successfully for the 2026-11-12
  promotion — reuse it unchanged.

**Exact sequence, once credentials exist** (nothing below should run without your separate
authorization per this round's instructions):

```
# 1. S&S (safe to re-run any time; per-category cap default 20 -- raise for a real full resync)
PER_CATEGORY_LIMIT=9999 PRODUCT_TYPES=<all mapped types> \
  ./scripts/watchdog-import.sh ss-resync.log 240 <PRODUCT_TYPES>

# 2. SanMar (once per calendar day only)
node scripts/import-sanmar-catalogue.mjs

# 3. Re-export + verify BEFORE promoting (never skip this step)
node scripts/export-products-for-frontend.mjs   # writes a STAGED file, not the live one directly
node scripts/verify-staged-pricing.mjs          # independent re-check against the live DB

# 4. Only after a clean verify: promote the staged file, following
#    docs/catalog-replacement-procedure-2026-11-11.md exactly (dev/Preview only, per standing rule)
```

**What "tested" means here, honestly**: the scripts were read and reasoned about, not executed —
there is no live DATABASE_URL/supplier credential in this environment to run them against. This is
a reviewed, ready runbook, not a dry-run with real output.

## 6. Credentials/environment variables required (names only — never commit or print values)

For `catalogue-engine/.env` (none currently present — only `.env.example`):

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | catalogue-engine's own Postgres connection (Prisma) |
| `SSACTIVEWEAR_ACCOUNT_NUMBER` / `SSACTIVEWEAR_API_KEY` | S&S Activewear Canada API |
| `SANMAR_CUSTOMER_ID` / `SANMAR_EDI_EMAIL` | SanMar Canada PromoStandards Bulk Data |

For the export-via-REST fallback path (`export-products-via-supabase-rest.mjs`,
`verify-staged-pricing.mjs`) — only needed if `DATABASE_URL` genuinely isn't obtainable:

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Whichever Supabase project actually hosts catalogue-engine's schema (confirmed THIS round: **not** `yqtkfogdcozqrvqblicn`, the website's own staging project) |
| `SUPABASE_SERVICE_ROLE_KEY` | Service-role key for that same project |

No values are recorded anywhere in this document or any commit.

## What was actually checked this round (for the record)

- Read: `export-products-for-frontend.mjs`, `catalogue-import.ts`, `promote.ts`, both supplier
  connectors, `route-map.mjs`, `watchdog-import.sh`, `verify-staged-pricing.mjs`,
  `export-products-via-supabase-rest.mjs`.
- `git log` on `src/lib/generated/products.json` (full history, confirmed last pricing-relevant
  commit).
- Two read-only Supabase probes against the website's own staging project (confirmed
  catalogue-engine's schema is not there) — no write, no migration, no RLS/grant change.
- No live supplier API call, no DATABASE_URL connection (none available), no bulk database write.
