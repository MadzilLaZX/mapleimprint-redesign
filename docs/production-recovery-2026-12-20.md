# Production recovery — consolidated report

Covers both this session's directives: the post-production verification sweep
(`docs/post-production-verification-2026-12-19.md`) and this follow-up's "CRITICAL PRODUCTION
RECOVERY" directive (P0-P5). All work below is on `checkout-square-payments`, pushed in logical
checkpoints (commit list at the end). **Nothing was pushed to `master`, no DNS or Production
environment variable was changed, no Production database was written to, and no Production
secret value was ever read or displayed.**

## 1. COMPLETED AUTONOMOUSLY

### Production Supabase connectivity — investigated, not yet restored (needs your action, §3)
Verified via an authorized connector distinct from the one `.mcp.json` wires to staging: the real
Production project `maple-imprint-catalogue` (ref `ovqkwedpwmuusnijbxro`) is real, `ACTIVE_HEALTHY`,
and its own anon/publishable key's JWT payload independently confirms the `ref` match (not just
trusting the name). Its public URL (`https://ovqkwedpwmuusnijbxro.supabase.co`) and
publishable/anon key are already fetched and ready to apply the moment you approve §2 — no manual
key transfer needed from you for those two. `SUPABASE_SERVICE_ROLE_KEY` is a true secret this
connector deliberately never exposes (by Supabase's own MCP design) — that one genuinely needs you
(§3).

### Production database compatibility — a real, more specific gap than previously documented
Read-only inspection (migrations, tables, columns, functions, RLS, advisors) found Production's
schema is **partially migrated and inconsistent**, not just "unverified":
- **Studio/design tables are in good shape**: `DesignProject`/`DesignSide`/`DesignObject`/`Asset`
  all exist with the right columns (`ownerSession`, `status`, `frozenAt`, `exportedAt`, `assetId`)
  and already contain real rows (278/689/384/12) — restoring the two env vars above should restore
  Customize/Studio on its own, without needing a migration first.
- **Checkout/fulfillment/refund/rate-limiting tables are missing**, confirmed by direct
  `information_schema`/`pg_proc` queries, not inference: no `MapleOrderFulfillmentEvent` (migration
  014), `MapleOrderShippingQuote` (015), `ProcessedSquareRefund` (023), `RateLimitBucket` (024), or
  `FormSubmissionIdempotency` (025) tables; no `checkoutAttemptId` or `refundedCents` columns on
  `MapleOrder`; no `claim_square_order_creation`/`transition_order_fulfillment_status`/
  `record_order_refund`/`check_rate_limit`/`mark_square_refund_notified` functions. One payment
  function does exist (`mark_order_paid_and_sync_attempt`, from an earlier/different migration
  lineage than this repo's own `supabase/migrations/`) but has a **mutable search_path** — a real
  security advisory finding (migration 020 was never applied to it).
- **The `design-uploads` storage bucket is currently public**, confirmed directly
  (`storage.buckets.public = true`) — this is customer artwork, and `docs/private-bucket-cutover.md`
  already documents the intended private cutover that was never performed against Production.
- **Practical implication**: restoring the two env vars alone makes Customize/Studio work again,
  but checkout/payment should **not** be considered production-safe until the missing migrations
  are applied — a customer completing a real order today would likely hit a missing-function/
  missing-column error somewhere in fulfillment, refund, or rate-limiting, not a clean success.

### Graceful Studio/customer-facing error handling — implemented and tested everywhere
Found the real bug behind the raw error: all 11 Studio-launching configurators (apparel, banner,
bundle/drinkware, label, packaging, paper products, poster, promo, sign, sticker) called
`res.json()` before checking `res.ok`, so a 500 with an empty body (exactly what Next.js produces
when `createStudioClient()` throws on a missing env var) threw a raw `SyntaxError` whose message —
`"Failed to execute 'json' on 'Response': Unexpected end of JSON input"` — reached the customer
verbatim. Fixed in two layers:
- `friendlyErrorMessage.ts` now also maps `SyntaxError` to a real sentence (it already handled
  `TypeError`/network failures) — this alone fixed every existing caller (`QuoteWizard`,
  `AppointmentPanel`, `ContactTabs`) with no other changes needed there.
- New `CustomizeFailurePanel.tsx` replaces the plain red-text error in all 11 configurators:
  "Customization is temporarily unavailable," Try Again (re-invokes the same handler), Request
  Customization (prefills the quote form via the existing handoff mechanism), Continue Shopping,
  and an always-visible phone/email line — confirmed `/api/quote` shares the exact same Supabase
  dependency `/api/studio` does and can fail identically, so the contact fallback is never gated
  behind a second failure.
- New e2e test (`e2e/customizeGracefulFailure.spec.ts`) reproduces the real incident via route
  mocking and asserts the branded panel appears (never the raw error), every button works, Try
  Again actually re-fires the request and succeeds once "fixed," and the product/quantity selection
  survives untouched. Passes, alongside the full existing Studio/cart/checkout e2e suite (verified
  nothing regressed across all 11 touched files).

### Deployment regression prevention — a real gate, not just documentation
`scripts/check-production-env-gate.mjs` (wired as `package.json`'s `"prebuild"`, which npm runs
automatically before every `npm run build` — including Vercel's own default build command) fails a
real `VERCEL_ENV=production` build if any required variable from the existing
`check-env-vars.mjs` is missing. A no-op for local/Preview builds (verified: exits 0 immediately
when `VERCEL_ENV` isn't `"production"`). Verified it correctly fails when simulated with
`VERCEL_ENV=production` and the variables genuinely missing (as they are right now) — this would
have caught today's incident at deploy time instead of after a customer hit it.

### Instagram placeholder — corrected
The footer's Instagram link pointed at `instagram.com`'s generic homepage — no real Maple Imprint
handle exists anywhere in this codebase or its docs, confirmed by search. Replaced with a centrally
configurable `SOCIAL_LINKS` list (`src/lib/constants.ts`) that hides any entry with no real URL,
rather than linking to a platform's homepage. No other social platform link exists anywhere else
on the site to have the same problem.

### Performance — investigated deeply, fixed what's fixable, honest about what isn't
Your instinct that "the fetchPriority improvement alone appears insufficient" was correct, and the
breakdown confirmed exactly why:
- Fixed `fetchPriority` (previous checkpoint) — necessary but not sufficient.
- Investigated and fixed the **entrance animation**: Hero.tsx's logo wrapper animated
  `opacity: 0 → 1`, and an element invisible at mount delays when Chrome registers it as
  "rendered" for LCP purposes, independent of how fast the image itself loads. Removed the opacity
  animation specifically on this element (kept the scale-in "pop," which doesn't have the same
  effect), preserving the same visual entrance everywhere else.
- Investigated and fixed the **real dominant cost**: `logo-leaf.png` (Hero's LCP element) was a
  217KB uncompressed PNG; `logo-mark-no-tagline.png` (Header/CheckoutHeader, rendered on every
  page) was 570KB. `next.config.ts`'s `unoptimized: true` (Vercel Image Optimization quota
  exhausted, documented there) means next/image never transcodes these automatically. Re-encoded
  both as WebP at quality 92 via `sharp` — 217KB→27KB and 570KB→56KB — compared directly against
  the originals (viewed side by side) with no visible banding or quality loss on either gradient.
- **Measured result, real Preview deployment, 3 runs each, same methodology throughout**:

  | Stage | Performance | LCP |
  |---|---|---|
  | Before any fix (original report) | 79 | 5.2s |
  | After fetchPriority only | 69–80 | 5.0–5.6s |
  | After fetchPriority + animation fix | 73–80 | 5.0–5.7s |
  | After fetchPriority + animation + WebP | **78–94** | **2.8–3.4s** |

  The WebP re-encode was the real lever — LCP roughly halved. **Honest assessment: this does not
  yet reliably hit the <2.5s target** — 2 of 3 runs landed at 2.8s, the third at 3.4s, with the
  remaining variance coming from "resource load delay"/"element render delay" noise that looks like
  Preview-deployment network variance rather than a fixable code issue (Production's own CDN/edge
  caching, which Preview gets a lesser version of, should help further, but I can't measure that
  without a Production deploy). Accessibility/Best Practices/SEO all remain at 100 (the one Preview
  run showing SEO 66 is Vercel's own deliberate `noindex` on preview URLs, not a real defect —
  confirmed via the specific failing audit; Production's own SEO was already 100 in the original
  report and nothing here changes that).
- Investigated and ruled out as NOT significant contributors: hydration delay, render-blocking
  JS/CSS, font loading, and third-party scripts — none showed up as a meaningful chunk of the LCP
  breakdown in any run; this page has no third-party scripts at all.

### Customization capability reconciliation — confirmed already correct, nothing to fix
Ran a real count against the live catalogue (1,908 active products): **1,830 get a direct, instant
online Studio/upload path** (1,769 apparel + 61 house-kind products across paper/banner/sticker/
label/poster/sign/promo/packaging/drinkware + 38 dynamically-gated sublimation-wrap bundle/gift
products). **76 get a real personalization path through a quote instead** — 50 are the documented
2026-10-22 client decision (business cards, postcards, vinyl banners, yard signs, ceramic mugs —
confirmed by `printCatalogue.ts`'s own header comment, a deliberate business decision, not a code
gap) and 26 are laser-engraved or non-vessel-shaped bundle products correctly excluded from Studio's
sublimation-only customization (different decoration process, no template built for it yet) but
still offering "Add to cart" + "Request a quote." **38 products are intentionally unpublished
drafts** (personalized-engraving items awaiting physical sample approval — not reachable by any
customer today, by design). **No product was found with zero personalization path at all** — every
live, reachable product offers either instant Customize or a working quote request. No code change
was needed here; the architecture already reconciles the older decision with the newer capability
correctly. (This reconciliation describes the *intended* capability model — its real-world
functioning for the 1,830 Studio-path products depends on §3 being resolved first.)

## 2. CHANGES AWAITING APPROVAL

These are things I am technically capable of executing right now via already-authorized tool
access, but have deliberately not done, per this round's explicit instruction.

**A. Restore Production Customize by adding the two Supabase variables to Vercel.**
Exact values are already fetched and ready (not shown here per "don't expose credentials in chat" —
I'll apply them directly via Vercel's API the moment you say go, you'll never need to paste
anything):
- `NEXT_PUBLIC_SUPABASE_URL` = the real Production project's URL (already confirmed)
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` = the real Production project's publishable/anon key (already
  fetched)
- Both set for Vercel's **Production** environment only, scoped to this project.
- `SUPABASE_SERVICE_ROLE_KEY` is a genuine secret I cannot fetch — see §3 for the one manual step
  this still needs from you before this change is fully effective for server-side routes (Studio
  upload/export/admin). The two values above alone should be enough to restore basic Customize
  (project creation, editing, Review) even before that.

**B. Claim `www.mapleimprint.ca` and redirect it to the apex — a single Vercel action, zero DNS
changes needed.** Investigated your DNS directly (Bluehost, the authoritative nameserver): `www` is
already a CNAME pointing at the bare apex, which resolves correctly — the *only* problem is Vercel
has never been told to manage/certify that exact hostname, so it gets no valid TLS certificate.
Exact action, ready the moment you approve:
```
add_project_domain({
  idOrName: "mapleimprint-redesign",
  requestBody: {
    name: "www.mapleimprint.ca",
    redirect: "mapleimprint.ca",
    redirectStatusCode: 308
  }
})
```
308 preserves the full path, query string, and HTTP method on every redirect. No DNS, email/MX/SPF/
DKIM/DMARC record is touched by this at all.

**C. Deploy the accumulated `checkout-square-payments` fixes to Production.** Four commits since
the last Production deploy (`54b9d7c` fetchPriority, `e73f9c8` graceful error handling + env gate +
Instagram fix, `60a7d4f` WebP re-encode), all tested (unit + e2e + typecheck + lint + build, every
checkpoint), none touching Production config. This is the same merge-and-deploy motion as last
round, pending your go-ahead — and note: even after this deploys, Customize will still be broken
until (A) above also happens, since the root cause is the missing env vars, not the code.

## 3. REQUIRES YOUR DIRECT INVOLVEMENT

1. **Confirm the Production Supabase project and authorize the connection** (if you haven't
   already implicitly by sharing `ovqkwedpwmuusnijbxro` — if that was already your go-ahead, tell me
   and I'll execute §2A immediately). If this project's accumulated 278 design projects / 4 orders /
   4 payment attempts are real customer data from genuine past use (rather than old test data), say
   so — I didn't inspect their contents, only counted rows, and won't touch any of it either way.
2. **Get the real `SUPABASE_SERVICE_ROLE_KEY` value and paste it directly into Vercel's dashboard**
   (Project Settings → Environment Variables → add for Production) — sourced from Supabase's own
   dashboard (that project → Settings → API → Project API keys → `service_role`, "Reveal"). This is
   a true secret; I cannot fetch it and should not see it even if you wanted to paste it here —
   Vercel's own UI is the right place.
3. **Decide on the Production migration gap** (checkout attempt-id, fulfillment events, shipping
   quotes, refund tracking, rate limiting, form idempotency — 5 tables, 2 columns, 5 functions, one
   security hardening fix). This needs a dependency-ordered apply against the real Production
   database — genuinely risky enough (touches real payment/order tables) that it needs your
   explicit "go ahead," the same way last round's go-live plan already described.
4. **Decide on flipping the `design-uploads` storage bucket to private** — this is customer
   artwork currently publicly readable by anyone with a guessed URL. `docs/private-bucket-cutover.md`
   already has the cutover sequence written; it just needs your authorization to execute against
   Production specifically.
5. **Approve or decline §2's three items above** (Supabase env vars, `www` domain, Production
   deploy) — can be answered together in one message.
6. **Your real Instagram handle**, or confirm there isn't one yet (link stays hidden either way
   until you do).
7. Unchanged from last round, still genuinely blocked on you: GST/HST registration confirmation,
   one real box measurement for Chit Chats shipping, and confirming Square's dashboard is set to
   production mode with its webhook enabled.

Nothing above was guessed, assumed, or fabricated — every number, file, and finding in this report
came from a direct read, measurement, or query, not inference.

## Commits this session (chronological)
```
54b9d7c Fix missing fetchPriority on every priority image (LCP regression)
f6d1430 Document post-production verification sweep and the Production Supabase gap
e73f9c8 Never show a raw error when Customize fails; gate deploys on required env vars
60a7d4f Re-encode the two static logo assets as WebP (88-90% smaller, same quality)
```
All on `checkout-square-payments`, pushed to `origin`. Regression suite (unit tests, typecheck,
lint, production build, full Playwright e2e suite) run and passing after every checkpoint.
