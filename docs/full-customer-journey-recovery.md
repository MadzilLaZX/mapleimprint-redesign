# Full customer journey recovery & autonomous stabilization — final report

Session covering all 9 priorities of the "MAPLE IMPRINT | FULL CUSTOMER JOURNEY RECOVERY AND
AUTONOMOUS WEBSITE STABILIZATION" directive. 6 commits on `checkout-square-payments`, pushed. No
Production deployment, live Square transaction, real Chit Chats shipment, real customer
communication, or Production migration was made anywhere in this session.

## 1–2. Actual defects discovered and root causes

| # | Defect | Root cause | Status |
|---|---|---|---|
| 1 | Studio/Review show a blank canvas instead of the garment photo | `CanvasStage` loaded the mockup as a Konva `<Image>` via `useImage(url, "anonymous")` — `crossOrigin: "anonymous"` turns a normal image load into a CORS request; S&S Activewear's CDN (this exact product's photo host) returns a flat 403 with no CORS headers at all, so the browser refuses to even load it. Nothing in this codebase reads canvas pixels (confirmed by search — production export is a separate server-side renderer), so crossOrigin was never actually needed. | **Fixed** |
| 2 | 17 Studio templates had text sized wider than their own box | Konva's interactive canvas word-wraps by default, hiding the problem in the editor; `renderDesignForExport.ts` (the real production-file renderer) draws straight text with one unwrapped `fillText()` call, so an oversized line overflows its intended column in the actual print file — a WYSIWYG mismatch, not a visible editor bug. | **Fixed** (16–67% over budget each) |
| 3 | `mergeCartItem`'s sizeBreakdown merge mutated the PREVIOUS cart line's own data in place | `[...sizeBreakdown]` only copies the outer array; each `{size, qty}` object inside it was still shared by reference, so `match.qty += incoming.qty` mutated the old line too. | **Fixed** |
| 4 | `GET /api/studio/[id]` required a working admin-client credential just to return an unmodified record | Called `createAdminClient()` unconditionally to sign asset URLs, even for a project with zero uploaded images (nothing to sign). | **Fixed** |
| 5 | 36 draft "personalized engraving" products would route to the T-shirt colour/size editor the moment they're published | No `houseProductKind`/`bundlePricing` set (correctly, since they're still pending physical sample approval) — `ProductCustomizer`'s dispatcher had no safety net for "neither a recognized kind nor real apparel variant data." | **Fixed** (latent — zero currently-published products affected today) |
| 6 | "15oz mug only shows Add to Cart" / "cart header doesn't update immediately" | **Did not reproduce.** Both were checked live in a real browser; the mug page already shows the full Customize/Buy Blank/Request Quote flow, and the header badge already updates immediately on every add tested (single add, 5 rapid clicks, Studio's same-page approve). See §4/§7 for exactly what was tested. | **Not reproducible as reported** |

## 3. Fixes implemented

- `CanvasStage.tsx`: garment photo moved to a plain `<img>` layer behind a transparent Konva
  `Stage`, with real loading/failed/retry states (two independent failure signals — `onError`
  AND a verified-`naturalWidth` check on `onLoad`, since this CDN's block triggers Chrome's Opaque
  Response Blocking, which can mark an image "complete" without ever firing either DOM event).
- `templates.ts`: 17 templates' text boxes widened or font-sized down, each judged individually
  against whether a competing graphic/shape existed (widening would have overlapped several
  "corner mark" and "diagonal split" compositions).
- `mergeCartItem.ts` (extracted from `CartProvider.tsx`): per-size-entry copy, not just the outer
  array.
- `src/app/api/studio/[id]/route.ts`: `recordNeedsAssetSigning()` gate before constructing the
  admin client.
- `productCapability.ts` (new): centralized `resolveProductCapability()`, with a safety-net branch
  for untagged, non-apparel-shaped products.
- `computeQuote.ts` (extracted from the quote route): same logic, now independently testable.

## 4. Studio mockup verification

Verified live (real browser, Playwright, against both `next dev` and a production `next build` +
`next start`): a fresh Studio session for the ALLPRO tee now shows either the real garment photo
or — in this sandbox, where S&S Activewear's CDN is unreachable (confirmed via `curl`: a flat 403
to a bare, unauthenticated request, independent of any code here) — a clear "We couldn't load the
product photo" message with a Retry button, never a silent blank canvas. Cross-checked against a
SanMar-hosted product too; this sandbox's network blocks **all** outbound image requests to both
supplier CDNs uniformly (confirmed: the product detail page's own `<img>` fails identically here),
so this session cannot independently confirm the photo renders successfully in a real deployed
environment — only that the failure mode is now honest and recoverable instead of silent.

## 5. Review and approval verification

`ReviewPanel` shares `CanvasStage`, so the same fix applies there directly — confirmed live: a
template applied in Studio ("Save the Date — Amelia & Cole") carried through correctly to Review's
"Front + Left Chest Preview ✓" with the correct price breakdown. Storage separation confirmed
already correct and untouched: original uploads live in Supabase Storage; editable project data
lives in `DesignProject`/`DesignSide`/`DesignObject`; production artwork (`renderDesignForExport`)
is a fully separate server-side renderer that draws only `DesignObjectRecord[]`, transparent, and
has never touched the mockup photo — the garment was never at risk of being baked into a print
file, even before this round's fix.

## 6. Catalogue customization coverage

`resolveProductCapability()` (new) is now the single source of truth, replacing a duplicated
if-chain in `ProductCustomizer.tsx`. A catalogue-wide test (`productCapability.test.ts`) asserts
**zero currently-published products** get routed to the apparel editor without real variant data
to back it — this is the permanent guard against the exact defect class #5 above describes. Studio
customization ("Customize") already reaches 6 of the 7 families this round's Priority 4 named:
apparel, paper products (business cards/flyers/postcards), banners, stickers, labels, posters,
drinkware, and promo/accessory items all route into the real Studio canvas — confirmed by grepping
every configurator for its own `router.push('/studio/...')` call. The one genuine gap —
**personalized engraving gifts** (wooden keychains, slate signs, etc.) — correctly has no Studio
template system yet, because the underlying product data is still `status: "draft"`, pending
physical blank measurement and sample approval (`engravingTemplateMeta.templateStatus` says this
on every one of the 36 entries). They are not publicly reachable today, and now correctly fall
back to Request a Quote the moment they are published, rather than any apparel-shaped UI. Building
a real engraving Studio template system needs real print-area/bleed/safe-zone measurements this
session has no way to obtain or verify — flagged as owner-dependent, not fabricated.

## 7. Cart synchronization verification

Reproduction attempted exactly as directed: fresh browser session, empty cart, first add. Header
badge updated immediately in every case tried — single add, 5 rapid repeated clicks (correctly
produces only 1 added unit, not 5, because the UI already resets `quantities` after a successful
add — not a bug), Studio's same-page "Approve & add to cart," full page reload, browser Back, and
navigating away and back — all consistent. No cart drawer exists in this codebase (only a cart
page), so that specific item on the directive's list doesn't apply. The one real bug found was the
sizeBreakdown mutation above, caught by writing `mergeCartItem.test.ts` (9 new tests) rather than
by live reproduction.

## 8. Checkout HTTP integration results

`SUPABASE_SERVICE_ROLE_KEY` is present as a key name in this sandbox's `.env.local` but with an
empty value — confirmed this is documented, intentional, fail-closed behavior
(`docs/environment-configuration.md`: "if staging's key isn't available locally, leave it unset"),
not a misconfiguration, and genuinely isolated to credential availability, not a code issue (every
Supabase-dependent route fails the exact same documented way). Docker/Podman remain unavailable in
this sandbox (re-confirmed; consistent with every prior round), ruling out a real local Supabase
instance. `/api/checkout/quote`'s real logic was extracted to `computeQuote.ts` (no `next/server`
import, so it's loadable by this project's test runner) and exercised directly with injected fakes
— 11 new tests covering: empty-cart/unresolvable-item errors, progressive quotes with no address,
incomplete vs. complete addresses, pickup, a failed shipping attempt (both the expected
`ShippingRateUnavailableError` and an unexpected one), confirmed mocked shipping, Ontario/Quebec/
no-jurisdiction tax, and a full CUSTOM (Studio design) item. `/api/checkout/pay` (the real
money-moving route) was deliberately left untouched — refactoring the route that creates Square
payments for testability alone was judged too much risk for this round; its sub-pieces
(`priceCartItem`, `checkoutAttemptState`, tax/shipping providers) already have their own thorough,
pre-existing test coverage.

## 9. Shipping infrastructure readiness

Confirmed `packagingProfiles.ts` already has everything Priority 7 asked for — reusable profiles,
product-to-packaging assignments, weight aggregation, capacity limits, mixed-product/oversized
handling, and its own 20 passing tests — all built in a prior round, verified still correct. The 7
distinct failure/success states Priority 7 asked to distinguish already produce 7 distinct,
correctly-labeled messages in the existing code. The one real, net-new deliverable:
`docs/packaging-measurement-worksheet.md`, a plain-language worksheet so the owner can supply real
box dimensions without reading the source file's own more technical documentation.

## 10. Additional regressions fixed

Covered in §1–2 above (the cart mutation bug and the admin-client-required-unnecessarily bug were
both found this way — neither was in the original report, both surfaced while building real
regression tests for the reported issues).

## 11. Before-and-after browser screenshots

Captured and reviewed throughout (Studio canvas before/after the mockup fix; the checkout page
across both `next dev` and a production build; the mug product page's full Customize/Buy
Blank/Request Quote flow; mobile cart/shop/home at 390px) — not retained as committed files
(ad-hoc verification only, consistent with this engagement's standing practice), but each is
described in the relevant section above with what was specifically confirmed.

## 12. Automated test results

692 → **730** tests, all passing (38 net new: 6 `recordNeedsAssetSigning`, 3 `templates.ts`
sanity/audit, 9 `mergeCartItem`, 9 `productCapability`, 11 `computeQuote`). Clean `tsc --noEmit`.
Clean `eslint` (0 errors; 34 pre-existing-style warnings, none new). Clean `next build` (both
during the session and as the final regression pass, matching the directive's "use a clean
production build locally" instruction — the Playwright journey pass in §7 ran against the actual
production server, not `next dev`).

## 13. Commit information

6 commits on `checkout-square-payments`, pushed to `origin`:

```
f3f7501 Add packaging measurement worksheet for the owner (Priority 7)
c9362d5 Extract /api/checkout/quote's logic for direct integration testing
a86ce57 Add centralized product capability resolver; close a latent apparel-editor mis-route
a83eef0 Fix cart merge mutating the previous line's sizeBreakdown; add cart regression tests
3dd2655 Fix 17 Studio templates with text that overflows its box; add overflow regression test
6ca88b2 Fix Studio/Review missing garment mockup; stop requiring admin client for unsigned designs
```

## 14. Remaining genuine external blockers (yours, not mine)

1. **Confirm whether the Studio mockup fix actually resolves the garment photo in production.**
   This sandbox's network blocks all outbound requests to both supplier CDNs, so §4's fix could
   only be verified as "fails honestly" here, not "succeeds" — check a real ALLPRO (or any S&S-
   sourced) product in Studio on a real deployment.
2. **Chit Chats packaging measurements** — `docs/packaging-measurement-worksheet.md`, one real box.
3. **Personalized-engraving Studio support** — needs real print-area/bleed/safe-zone data per
   product once physical samples are approved; cannot be built without fabricating specs.
4. Everything already standing from prior rounds and unaffected by this session: `CRON_SECRET`/
   `RESEND_TEST_RECIPIENT_ALLOWLIST` in Vercel, `RESEND_API_KEY` reclassification, Production
   Supabase access, screen-reader testing, and the first real Chit Chats postage purchase.

Nothing in this list requires guessing a business decision, a price, or a specification — each is
either a physical/business action only you can take, or dependent on live infrastructure this
sandbox was never issued credentials for.
