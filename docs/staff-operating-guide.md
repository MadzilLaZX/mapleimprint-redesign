# Staff operating guide

Covers exactly what the `/admin` section can do today — nothing here describes a feature that
doesn't exist yet. If a task below isn't possible in the UI, that's stated explicitly rather than
implied.

## Logging in

Go to `/admin/login` and enter the shared staff password (`ADMIN_PASSWORD`). There are no
separate per-staff accounts — anyone with the password has full access to everything below. The
session lasts 12 hours, then you'll need to log in again.

## Processing a paid order

1. Go to `/admin/orders`. Filter by payment status (`Paid`) and/or fulfillment status, or search
   by order reference, customer name, or email.
2. Click the order's reference to open its detail page. You'll see the customer's contact info,
   fulfillment method (pickup or delivery address), order total breakdown, and — for delivery
   orders — any stored Chit Chats shipping quote.
3. The **Fulfillment** panel shows the order's current stage and the one next action available:
   - `Not started` → **Mark In production** (the first real action; "Awaiting production" is set
     automatically the instant payment succeeds, before you do anything).
   - `In production` → pickup orders show **Mark Ready for pickup**; delivery orders show a
     carrier + tracking number field and **Mark Shipped** (tracking number is required — the
     button won't submit without one).
   - `Ready for pickup` or `Shipped` → **Mark Completed** (asks you to confirm once, since it's the
     last stage and there's nothing after it to click).
   - Once `Completed`, the panel just says the order is done — there's nothing further to click.
4. Each click is final for that step — there's no "undo" button. If you click the wrong one, there
   is no in-app way to revert it (see "Mistakes" below).
5. The customer gets an automatic email the moment you mark a delivery order **Shipped** or
   **Completed** (pickup orders don't — you're handing it to them in person, so an email would be
   redundant). You don't need to send anything yourself.
6. For a delivery order with a stored shipping quote, you'll see the order, destination, service,
   quoted cost, and draft shipment id, plus a **Purchase postage** button that asks you to confirm
   once before doing anything. Clicking confirm will always show a "not available yet" message
   today — real label purchasing isn't turned on (see `docs/shipping-configuration.md` for why).
   It's there so you can see exactly what the real workflow will look like, not because it works
   yet. If it's ever turned on: purchasing checks the shipment's real status with Chit Chats first
   every time, so clicking it again after a confirmed purchase (or while one is still processing)
   can never create a second charge — if a purchase attempt's result is ever unclear, the screen
   will say so explicitly and tell you not to click it again right away; wait a moment and reopen
   the page instead, which safely re-checks the real status before allowing another attempt.

## Retrieving customer artwork

On an order or quote detail page, each line item shows its own file card, and a **Download all
files (.zip)** button retrieves everything for the whole order/quote at once (original uploads,
production-ready files, and a `design.json` reference file). This works the same way whether the
`design-uploads` bucket is public or private — the app always serves a valid link.

## Handling a quote request

1. Go to `/admin/quotes`. If anything is unanswered, a red banner at the top of the page shows
   the count and links straight to those quotes — it's computed independently of whatever
   filter/page you're currently on, so it's always accurate even if you're looking at a different
   view. Any quote still showing **Unanswered** (a red tag next to its status) has been sitting as
   `Submitted` for more than 48 hours — check these first so a real inquiry doesn't go cold.
2. Click a reference to see the customer's full submission (project description, quantity,
   budget, message, any attached files via the same ZIP download).
3. Use the **Quote status** dropdown to move it to `Reviewing`, `Quoted`, `Won`, `Lost`, or
   `Cancelled` — any status can go to any other (there's no fixed order, since real sales
   follow-up doesn't always move forward). Choosing `Won`, `Lost`, or `Cancelled` asks you to
   confirm once, since those read as final outcomes. **This only changes what staff see** — it
   never emails the customer or changes anything else about the quote.

## Handling a failed payment

There is no special UI for this. A failed payment just shows up in `/admin/orders` filtered to
payment status `Payment failed` — no fulfillment panel appears (only `PAID` orders get one). To
help a customer whose card was declined: ask them to retry checkout from their cart (nothing is
lost — the cart isn't cleared on a failed payment). There's no admin-side "retry" or "resend
payment link" button.

## Handling a shipping exception

If a delivery order's stored Chit Chats quote looks wrong, or a carrier loses a package, there is
no in-app correction tool — the order detail page only *displays* the quote that was captured at
checkout time, it can't be edited there. Handle the correction directly with the carrier and
update the customer manually; record what happened outside the app for now.

If a quote has a shipment reference shown as a clickable link, that opens Chit Chats' own real
tracking page for it — but that's the *quote*, created automatically when the customer checked
out, not necessarily the box that actually got packed and shipped (since real label purchasing
isn't turned on yet, there's no automatic link between the two). Don't treat it as proof of what
was actually sent.

## Mistakes — what you can't undo

- A fulfillment status transition, once clicked, has no "go back" button. (The underlying
  database does keep a permanent audit trail of every transition with a timestamp —
  `MapleOrderFulfillmentEvent` — so nothing is silently lost, but correcting a mis-click today
  requires a direct database fix, not something staff can do from `/admin`.)
- There's no way to cancel or refund an order from `/admin` — refunds are done directly in the
  Square dashboard (outside this app entirely).
- If two people (or two browser tabs) change the same quote's status at nearly the same moment,
  whichever one saves last wins — there's no warning and no history of the one that got
  overwritten. Low-risk in practice (there's one shared login, not per-staff accounts, and
  changing a quote's status doesn't affect the customer or any money), but worth knowing if two
  of you are ever looking at the same quote at once.

## What staff do NOT have access to

- Production Supabase, Square, or Chit Chats dashboards — those are separate logins, not reachable
  from `/admin`.
- Customer accounts — there's no customer login system; customers reach their own orders via
  `/account/orders` using their order number + email, not a password.
