# Payment idempotency: durable attempt state model (LIVE, both layers wired)

**STATUS UPDATE (2026-11-30): fully wired and live-tested against Square sandbox.** Everything
below describing the model itself is now accurate; only its framing as "proposed, not yet live"
is stale — kept as the original design record. Migrations 011-013 are applied to staging; the
decision logic (`checkoutAttemptState.ts`) is wired into `/api/checkout/pay/route.ts`. The one gap
this document originally deferred ("What this does NOT fully close," below) is now ALSO closed —
see "Update: the remaining gap is now closed" at the bottom of this document.

Written after tracing the full payment lifecycle in `src/app/api/checkout/pay/route.ts`
and `src/components/checkout/payment/SquarePaymentSection.tsx`.

## The gap, traced precisely

`SquarePaymentSection.tsx` generates `idempotencyKey = crypto.randomUUID()` once per page load,
and **regenerates it on every failed attempt or network error** (lines ~114-123). This is
*necessary*, not a bug by itself: Square's Web Payments SDK tokens (`sourceId`) are single-use, so
every retry's tokenize() call produces a different `sourceId`, and Square rejects reusing an
idempotency key against a changed request body. So the key has to change.

The consequence, in `/api/checkout/pay/route.ts`: the server's only notion of "have I seen this
attempt before" is `PaymentAttempt.idempotencyKey`. Since that key is different on every retry,
**every retry that follows a failure or network error creates a brand new `MapleOrder` +
`MapleOrderLine` + `PaymentAttempt` + Square Order**, with zero connection to the previous attempt.

Concretely: if attempt #1 actually succeeds — Square charges the card, our server records
`PAID` — but the HTTP response is lost before reaching the browser (dropped connection, closed
tab, timeout), the customer sees a generic error, retries, and attempt #2 charges the card again.
Nothing in the current code detects that attempt #1 already succeeded, because attempt #2 has no
way to look it up — it has a different `idempotencyKey` and no shared identifier at all.

This is a narrow window (requires the request to succeed server-side AND the response to be lost
in transit), but it's a real one, and it's exactly the kind of gap that's invisible until a real
customer hits it.

## The proposed model

Add a second identifier, generated **once per checkout session and never regenerated on retry**
(unlike the Square idempotency key) — `checkoutAttemptId`. The client keeps this stable across
every `/api/checkout/pay` call for one checkout attempt (e.g. a `useRef` initialized once when the
payment section mounts, the same lifecycle `idempotencyKeyRef` already has, just without the
reset-on-failure behavior).

```ts
// Proposed addition to SquarePaymentSection.tsx — NOT applied this round.
const checkoutAttemptIdRef = useRef<string>(crypto.randomUUID());
// ... included in every POST body as `checkoutAttemptId`, alongside the per-attempt idempotencyKey.
// Unlike idempotencyKeyRef, this one is NEVER reassigned inside submitToken()'s catch/error paths.
```

Server-side, **before** doing anything else, `/api/checkout/pay` looks up an existing `MapleOrder`
by `checkoutAttemptId` (the new unique-when-not-null column from migration 011) and feeds the
result into `decideCheckoutAttemptAction()`:

| Existing order found? | Status | Action |
|---|---|---|
| No | — | `CREATE_NEW_ORDER` — today's behavior, unchanged |
| Yes | `PAID` | `ALREADY_PAID` — return success immediately, **never call Square again** |
| Yes | `PENDING_PAYMENT` / `PAYMENT_FAILED`, no `squareOrderId` | `REUSE_ORDER_NEW_SQUARE_ORDER` — reuse the same `MapleOrder` row, still need a fresh Square Order |
| Yes | `PENDING_PAYMENT` / `PAYMENT_FAILED`, has `squareOrderId` | `REUSE_ORDER_REUSE_SQUARE_ORDER` — reuse both; only a fresh `Payment` (new idempotency key, since the source token is necessarily fresh) needs to be attempted |
| Yes | `CANCELLED` | `REJECT_CANCELLED_ORDER` — never silently resurrected by a stale retry; customer must start a new checkout (a fresh page load mints a new `checkoutAttemptId`) |

This closes the realistic common case: a webhook typically arrives within seconds of a real Square
payment completing, independent of whether our own synchronous response reached the browser. By
checking the order's *current* DB status first, a retry that happens after the webhook has already
landed will see `PAID` and stop — no second charge, no second Square call at all.

## What this does NOT fully close (as originally written)

A retry that fires **faster than the webhook arrives** (a genuine race, not just a lost response)
could still see a non-`PAID` status and proceed to attempt a second payment. Fully closing that
needs one more layer: before creating a new `Payment` against an existing `squareOrderId`, query
Square directly (`listPayments({ orderId: squareOrderId })` or equivalent) to check whether a
payment already completed for that order. This is the next step once sandbox access exists — it
needs real verification of the exact Square SDK call shape and response handling, which isn't
something to guess at without being able to test it. Documented here as the known remaining gap,
not implemented.

## Update: the remaining gap is now closed (2026-11-30)

The analysis above turned out to be slightly off target: the real route never lets two requests
attempt a `Payment` against the SAME `squareOrderId` without Square itself serializing them
(confirmed live, see migrations 012/013's comments — a genuinely concurrent second payment attempt
against an already-paid Square Order is rejected by Square with "The order is already paid," and
`alreadyPaidByConcurrentAttempt()` in the route already turns that into a clean success response).

The gap that WAS real and still open: `decideCheckoutAttemptAction()`'s `REUSE_ORDER_NEW_SQUARE_ORDER`
result can be returned to **two different concurrent requests** for the same `checkoutAttemptId`,
if both look up the order before either has persisted a `squareOrderId` onto it. Each would then
independently call `square.orders.create()`, producing two SEPARATE Square Orders for the same
logical attempt — which Square's own "already paid" check can't catch, since they're different
orders. Realistic trigger: not a double-click (the Pay button disables itself while `submitting`),
but a dropped/timed-out connection on the CLIENT side while the SERVER keeps processing the
original request to completion — the client resets and the customer retries with a fresh card
token but the same `checkoutAttemptId`.

Closed in `supabase/migrations/016_square_order_creation_claim.sql` +
`checkoutAttemptState.ts`'s `decideSquareOrderClaimOutcome()`: before calling
`square.orders.create()`, the route atomically claims that right via `claim_square_order_creation()`
(a `squareOrderCreationClaimedAt` sentinel column, self-healing after 30s in case a claimant
crashes mid-flight). A losing claim never proceeds to Square — it either short-circuits as
`ALREADY_PAID`, reuses a concurrent winner's `squareOrderId`, or returns the same "still
processing, check back shortly" response already used elsewhere in this route.

## Verification (2026-11-30)

1. **Unit** — `checkoutAttemptState.test.ts`: all 12 tests (7 original + 5 new for
   `decideSquareOrderClaimOutcome`) pass in isolation, no DB/Square dependency.
2. **Real staging Postgres, genuine concurrency** — after applying migration 016 to
   `mapleimprint-staging`, fired 4 truly concurrent calls to `claim_square_order_creation()`
   (parallel tool invocations, not sequential) against one synthetic `MapleOrder` row: exactly 1
   of 4 returned `claimed: true`, the other 3 correctly reported the live claim in progress. Also
   confirmed: a backdated (31s-old) claim is treated as stale and re-claimable (self-heal); an
   order already `PAID` short-circuits with `current_status: 'PAID'`; a row with a
   `squareOrderId` already set short-circuits reporting that id back. Synthetic row deleted after.
## Update: Square Order creation idempotency key switched to checkoutAttemptId (2027-01-02)

Round 7's checkout-crash-window audit (requested by the owner alongside authorizing production
payment reconciliation) found one more narrow instance of the same *category* of gap this document
already describes: `claim_square_order_creation()`'s claim self-heals after 30s by design (so a
genuinely crashed claimant doesn't permanently block retries) — but if the crash happens specifically
*after* `square.orders.create()` succeeds and *before* the resulting `squareOrderId` is persisted
(a single `await` apart, line ~557-560 of `pay/route.ts`), a retry arriving after that 30s window
re-claims and re-enters the `PROCEED_CREATE_SQUARE_ORDER` branch, calling `square.orders.create()`
again. The idempotency key passed to that call was `order-${body.idempotencyKey}` — but
`idempotencyKey` is regenerated by the client on every retry (by design, since each retry's
`sourceId` token is necessarily fresh), so Square would have no way to recognize the retry as the
same logical attempt, and would create a genuinely second Square Order.

Fixed by keying Square Order creation on the STABLE `checkoutAttemptId` instead
(`order-${body.checkoutAttemptId ?? body.idempotencyKey}`) — falling back to the old per-retry key
only for a caller that doesn't send `checkoutAttemptId` at all (optional field, unchanged
backward-compatibility posture). With this change, a re-entry into this branch after the self-heal
window gets the SAME Square Order object back from Square's own idempotency mechanism, not a new
one — closing this specific duplicate-order path the same way the payment side already relies on
Square's idempotency for "already paid" races.

Not yet re-verified against a real, deliberately-induced 30s-plus crash window (that would need a
way to actually suspend a real in-flight request past the claim's self-heal threshold, which wasn't
attempted this round) — the fix is reasoned from the exact mechanism `claim_square_order_creation`
and Square's own documented idempotency-key behavior already describe, consistent with this
document's existing verified claims, not independently re-proven end-to-end.

3. **Real deployed Preview + real Square sandbox, end-to-end** — used Playwright's network
   interception to let a real `/api/checkout/pay` request reach the real server in the background
   while simulating a dropped connection to the browser (mirroring the actual trigger: client sees
   failure, server keeps running), then immediately retried through the real UI with a fresh card
   token and the same `checkoutAttemptId`. Result: the background request lost the (older,
   already-existing) `checkoutAttemptId`-insert race and returned a clean 502 before ever reaching
   Square; the retry completed a real sandbox payment normally. Verified directly in staging
   Postgres afterward: exactly one `MapleOrder` (status `PAID`) and exactly one `PaymentAttempt`
   (status `SUCCEEDED`, one real `squarePaymentId`) existed for the attempt — no duplicate order,
   no duplicate charge. Test order deleted after. This run landed on the adjacent, previously-
   proven protection rather than isolating this specific migration's code path (the race window
   this migration closes is narrower — after the order row exists but before `squareOrderId` is
   persisted — and is inherently timing-sensitive to reproduce over a real network); the direct
   Postgres concurrency test above is the test that specifically isolates and confirms this fix.
