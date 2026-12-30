# Round 6 — live execution checklist

Read `docs/ROUND-6-REQUIREMENTS.md` first for the full verbatim directive this tracks. This file
is updated as work happens; it is the authoritative "what's actually done" record for Round 6 —
prefer it over any narrative report if they ever disagree, same convention as
`docs/ROUND-5C-PROGRESS.md` for the previous round.

Format per item: **Status** · **Implementation location** · **Verification evidence** · **Commit**
· **CI run** · **Remaining work / external blocker**.

## Phase 1 — fix the checkout server error

Status: **DONE.**

**What was broken:** `computeQuote()` (`src/lib/checkout/computeQuote.ts`) and both
`/api/checkout/quote` and `/api/checkout/pay` (`route.ts` in each) called `createAdminClient()` --
and, for `pay`, also `createSquareClient()`/`squareLocationId()` -- completely unguarded. A missing
Supabase/Square credential threw an unhandled error that crashed the route with a raw 500,
potentially exposing the missing env var's name in server logs reaching the client in some paths.
First found as a real, reproduced CI failure during Round 5C (commit `0fdc41f`'s console-error
allow-list papered over it rather than fixing it) and explicitly approved for a real fix in Round 6
Phase 1's own text ("I explicitly approve fixing the missing service-role credential handling").

**The fix:**
- `src/lib/checkout/checkoutServiceError.ts` (new): a shared helper that logs the real error
  server-side (`console.error`) and returns a sanitized `503 { error, code: "SERVICE_UNAVAILABLE" }`
  body -- the customer-facing message never includes the underlying error, an env var name, or any
  other internal detail.
- `computeQuote.ts`, `quote/route.ts`, `pay/route.ts`: each of the three specific construction call
  sites (`createAdminClient()` in all three; `createSquareClient()`/`squareLocationId()` in `pay`
  only) is wrapped in its own narrow `try/catch` -- deliberately not one broad catch-all around the
  whole function/route, so a genuine, unrelated downstream bug (pricing, tax, shipping) is never
  misclassified as "service unavailable." `pay/route.ts`'s Square-client-failure branch marks the
  already-created `PaymentAttempt` row `FAILED` without deleting the `MapleOrder`, matching the
  file's own pre-existing cleanup asymmetry (a reused order from an earlier attempt must never be
  deleted here; only a judgment call about which case this is would justify it, and that can't be
  made reliably at this point in the function).
- Dedicated tests exploit this sandbox's genuine, long-documented lack of real Supabase credentials
  as a deterministic fixture for the real (unmocked) failure path: a new test in
  `computeQuote.test.ts`, and a new standalone file `route.serviceUnavailable.test.ts` (the only
  `pay` test file that doesn't `mock.module()` the Supabase/Square clients, specifically so the real
  construction failure runs). Both added to `package.json`'s `test` script.
- Directive's explicit "review commit `0fdc41f`, remove the overly broad suppression, ensure the
  normal visual sweep exercises a functioning checkout quote path, verify both successful and
  failed scenarios": `visualResponsiveSweep.spec.ts`'s "checkout-with-items" surface no longer
  tolerates a known-broken real request -- it now mocks `/api/checkout/quote` at the browser
  network layer (new `e2e/checkoutQuoteMocks.ts`, same `page.route()` pattern as
  `studioMocks.ts`/`quoteMocks.ts`) with a real, honest "delivery, no address yet" progressive
  quote response, and asserts the real resolved subtotal renders. A new dedicated spec,
  `checkoutQuoteServiceUnavailable.spec.ts`, mocks the 503 failure shape and confirms the customer
  sees the real sanitized message, no Supabase/env-var detail leaks to the page, and the cart item
  already in the cart is still visible afterward (the directive's "preserve cart/designs"
  requirement).
- One genuine, unrelated finding surfaced and corrected along the way: the removed allow-list's old
  entry for an `"eval() is not supported"` console message was wrongly attributed to the 500 crash.
  Re-running the fix against a real, successful mocked quote still logged the identical message --
  proving it's unrelated. Root cause: `next.config.ts`'s `SQUARE_CSP` omits `unsafe-eval` from
  `script-src`, scoped to `/checkout/:path*` only (Square's own requirement) -- React dev mode's
  debug-only stack-trace reconstruction is blocked by that CSP regardless of the quote's outcome,
  and (per React's own logged message) never happens in a production build. Re-added, narrowly, for
  that one message only, with the corrected explanation in the surface's own comment.

**Verification evidence (real, not reasoned-about):**
- Local `node --test`: all 13 checkout-related unit tests pass (11 pre-existing +
  `computeQuote.test.ts`'s new missing-credential test + `route.serviceUnavailable.test.ts`), plus
  the two pre-existing `pay/route*.test.ts` files (4 tests) confirmed unaffected -- no regression.
- CI run [52648735262](https://github.com/MadzilLaZX/mapleimprint-redesign/actions/runs/52648735262)
  (Validation suite): unit tests + lint + typecheck + build all green, commit `a148a1f`.
- CI run [52648743103](https://github.com/MadzilLaZX/mapleimprint-redesign/actions/runs/52648743103)
  (Playwright, commit `a148a1f`): **failed** -- real, useful findings (not a false negative): the
  new dedicated spec timed out (missing a required size-selection step), and the "eval()" message
  was still present against a real successful quote, disproving the old allow-list's causal theory.
  Both fixed in commit `a795c1c`.
- CI run [52651205014](https://github.com/MadzilLaZX/mapleimprint-redesign/actions/runs/52651205014)
  (Playwright, commit `a795c1c`): **success** on both Desktop Chrome and Mobile Chrome --
  `visualResponsiveSweep.spec.ts` (full 8-breakpoint sweep, including the now-mocked-successful
  "checkout-with-items" surface), the new `checkoutQuoteServiceUnavailable.spec.ts`, and the
  pre-existing `checkoutOrderSummaryQuoteFailed.spec.ts` (run alongside as a regression check) all
  passed.

**Commits:** `a148a1f` (fix + tests + mock + progress-doc groundwork), `a795c1c` (two real CI
findings fixed).

**Remaining/known limits:** the Square-client-construction failure branch in `pay/route.ts` is
covered by the same `buildServiceUnavailableResult` helper already unit-tested via the admin-client
path, but isn't separately exercised against a real missing-Square-credential condition locally --
this sandbox has no reachable real Supabase project to get past the earlier admin-client check and
reach that branch with real env vars. Low risk: the helper itself is generic and already verified;
this is disclosed, not silently assumed.

## Phase 2 — complete the seven outstanding journeys

Status: NOT STARTED.

## Phase 3 — actually review the 120 screenshots

Status: NOT STARTED.

## Phase 4 — homepage performance optimization

Status: NOT STARTED.

## Phase 5 — Studio performance and reliability

Status: NOT STARTED.

## Phase 6 — product photography and dimensions

Status: NOT STARTED.

## Phase 7 — final pricing consistency

Status: NOT STARTED.

## Phase 8 — staff order and production handoff

Status: NOT STARTED.

## Phase 9 — final checkout and fulfillment acceptance

Status: NOT STARTED.

## Phase 10 — correct the launch sequence

Status: NOT STARTED.

## Phase 11 — final release candidate

Status: NOT STARTED.

## Phase 12 — owner deliverables

Status: NOT STARTED.
