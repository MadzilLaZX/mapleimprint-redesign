# Packaging measurement worksheet

For the business owner. This is the **only** remaining step before real Chit Chats shipping rates
can start working (see `docs/checkout-ux-tax-shipping-improvements.md §5` for how that was
confirmed). Everything else — profile storage, validation, weight aggregation, capacity limits,
mixed-cart/oversized handling — is already built in `src/lib/checkout/packagingProfiles.ts` and
covered by its own test suite (20 passing tests). It just has no real data in it yet, by design —
see that file's own header for why a placeholder was never acceptable here.

## What to do, per box you actually use to ship a customer order

Pick ONE real, physical box/mailer you already use (or plan to use) to ship one product. For each
one, fill in this table with a tape measure and a scale:

| Field | How to measure | Example |
|---|---|---|
| **Box name** | Whatever you'd call it (e.g. "T-shirt poly mailer", "Mug gift box") | Mug gift box |
| **Length, Width, Height (inches)** | The box's OUTER dimensions, as it actually ships — not the product inside it | 6 × 5 × 4.5 |
| **Empty weight (lb)** | The box itself, empty, on a kitchen/shipping scale — include any bubble wrap/tissue/dunnage you always pack with it, but NOT the product | 0.3 |
| **Max units per box** | How many of that ONE product size/style actually fit, physically tested (not a guess) | 1 |
| **Max weight per box (lb)** | A practical weight ceiling for this box — can be the same as (units × product weight + empty weight) if you've never overloaded it, or lower if you know it gets flimsy past a certain weight | 2.0 |
| **Which product(s) use this box** | Product name/slug as it appears in the catalogue | 15oz Sublimation White Mug (single-unit orders) |

Repeat the table for every distinct box you use. **One box can serve several different products**
if they're genuinely the same size/weight class (e.g. a standard poly mailer for both a t-shirt and
a similarly-sized hoodie would need its own, larger entry — don't reuse a tee's box for a hoodie).

## What NOT to do

- Don't measure a supplier's bulk shipping carton (the box 36 mugs arrive FROM the supplier in) —
  that's a completely different thing from the box you ship ONE customer's order in.
- Don't guess a number "close enough" — an unmeasured 0 is safer than a wrong number here, because
  a wrong number could quote a customer a shipping rate for a box their order won't actually fit
  in, or make a bigger box falsely qualify for a cheaper rate.
- Don't worry about bulk/case orders (a case of 36 mugs) yet — those ship on a pallet/freight basis
  that's a separate, later conversation; this worksheet is for single-customer-order parcels only.

## Once you have even ONE row filled in

Send it back (or add it directly to `PACKAGING_PROFILES`/`PRODUCT_PACKAGING_ASSIGNMENTS` in
`src/lib/checkout/packagingProfiles.ts` — that file's own header has the exact 3-step format).
Real Chit Chats rate requests start working automatically for that product the moment its entry
exists — no other code change is needed, and nothing else in checkout needs to be told about it.

Starting with just your **single most-ordered product** is enough to unblock real shipping rates
for a meaningful share of orders immediately; the rest can follow at whatever pace is convenient.
