# Marketing & analytics integration readiness (2026-12-24)

Read-only review of the codebase. No external accounts created, no scripts added, no tracking
introduced, per this round's own explicit constraints.

## Current state: confirmed, not assumed

Grepped the full `src/` tree for every common integration signature (`gtag`, `fbq`, `GTM-`,
`dataLayer`, Meta Pixel, Google Ads conversion IDs) — **zero matches**. No Google Analytics, no
Google Tag Manager, no Meta Pixel, no Google Ads conversion tracking, no Merchant Center feed, and
**no cookie-consent / consent-management mechanism of any kind** exist anywhere in this codebase
today.

## Why no tracking code was added this round

A consent-management layer is a *prerequisite* for installing any of the above in a
Canada-operating business handling personal data — installing GA4/Meta Pixel now, even
"disabled by default," would leave real tracking code in the bundle with nothing gating it on
consent once a measurement ID is eventually configured. That's a genuine compliance gap to flag,
not something to half-build silently. This round's own instructions are explicit on this point
("do not introduce tracking without appropriate consent and owner authorization") — so this
section is a checklist and risk assessment, not new tracking code.

## What's already in good shape, confirmed this round

- **Real CAD pricing, consistent everywhere** (`catalogueDisplayPrice()` is the single source of
  truth for every listing surface, protected by `shopOrdering.test.ts`'s own "FULL CATALOGUE
  AUDIT" regression test) — a correct product feed/conversion-value foundation already exists,
  it's just not wired to anything yet.
- **Product structured data now exists** (this round, Phase 8) — a real prerequisite for Google
  Merchant Center product feed eligibility.
- **Checkout is deliberately disabled** (`CHECKOUT_DISABLED=true`) — this actually *helps* here:
  there is no risk of a real purchase event firing from unfinished tracking code, because there's
  no real purchase path to fire from yet.

## Integration readiness checklist

| Integration | Status | What's needed before activation |
|---|---|---|
| Consent management | **Missing** | A cookie-consent banner/CMP, gating all of the below behind actual user consent (not just a preference toggle) |
| Google Search Console | Not connected | Domain ownership verification (owner action, DNS/HTML-file, not a code change) |
| Google Analytics 4 | Not installed | A GA4 property + measurement ID (owner-created), then install behind the consent gate above |
| Google Tag Manager | Not installed | A GTM container (owner-created) — would replace a direct gtag.js install if chosen instead |
| Google Merchant Center | Not connected | A real product feed; **Product structured data is now in place** (Phase 8) as the on-site half of this; still needs a Merchant Center account (owner) and a feed export job (not built this round — a real recurring job, out of scope without explicit sign-off) |
| Google Ads conversion tracking | Not installed | A real purchase event can't exist until checkout itself is live; wiring this before that would risk exactly the "fire before a genuinely confirmed payment" failure mode this round's own rules warn against |
| Meta Pixel / Meta Ads | Not installed | Same consent-gate and checkout-live prerequisites as GA4/Google Ads |
| Social sharing (Open Graph/Twitter Card) | **Already present** (`layout.tsx`, `og-image.png`), per-product OG images on product pages (confirmed in Phase 8 work) | None — already working |

## Recommended event inventory for when tracking is eventually installed

Not implemented (no consent gate exists to attach them to), but the EVENT NAMES a future
implementation should use, mapped to real, already-identifiable moments in the existing code —
so a future session isn't guessing:

- `view_item` — product detail page load (`ProductDetailPage`, has the full product + real price)
- `view_item_list` — category/subcategory listing render
- `search` — `/shop` search query (`ShopSearchInput`)
- `add_to_cart` — `CartProvider.addItem()` (already the single real add-to-cart call site)
- `begin_checkout` — `/checkout` page load (currently unreachable in a meaningful sense while
  `CHECKOUT_DISABLED=true`)
- `generate_lead` — a quote request submitted (`/api/quote`, `/api/contact?type=quote`)
- `purchase` — **only** from a real, server-confirmed Square webhook/payment event
  (`/api/webhooks/square`), never client-side on an optimistic UI state — this round's own rule
  against "purchase events firing before a genuinely confirmed payment" is already satisfied by
  this app's architecture (payment confirmation is server-side), a future implementation just
  needs to fire the pixel from that same server-side confirmation point, not from a client
  redirect.

## Explicitly not done this round

No GA4/GTM/Meta Pixel scripts added. No external marketing accounts created. No live dashboards
touched. No product feed published. No synthetic events sent anywhere.
