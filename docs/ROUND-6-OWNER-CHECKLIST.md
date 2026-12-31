# Round 6 — Owner Checklist

Written for: the business owner, not a developer. Every remaining action this round's work
turned up is listed below with what it is, why it matters, who should do it, where, what you'll
need, how to know it worked, and whether it stops the website from going live or stops real
payments specifically. Nothing here contains a password, API key, or other credential — where one
is needed, this says so without printing it.

Two separate questions run through this whole list, and they are not the same question:
- **Does this block putting the redesigned site online?** ("storefront deployment")
- **Does this block letting customers actually pay?** ("payment activation")

The site can go live with real payments still switched off while the remaining payment-related
items below are finished — that's the plan, not a workaround.

---

## 1. Confirm your database has real backups turned on

**What needs to be done:** Log into Supabase, open the Production project's Settings →
Database → Backups page, and confirm encrypted automatic backups are actually enabled.

**Why it matters:** This is the one safety net if anything ever goes wrong with the live
database. No one on the technical side can check or turn this on remotely — it's a
dashboard-only setting tied to your account.

**Who is responsible:** You (or whoever holds the Supabase account login).

**Where to complete it:** Supabase dashboard → the Production project → Settings → Database →
Backups.

**What information is required:** Your own Supabase login. Nothing else.

**How to confirm success:** The Backups page shows backups as enabled/active, with a recent
backup timestamp.

**Blocks storefront deployment?** Yes — this should be confirmed before anything is deployed to
Production.
**Blocks payment activation?** Yes, for the same reason.

---

## 2. Confirm your tax registration status (GST/HST)

**What needs to be done:** Confirm whether the business is currently registered to collect
GST/HST, and tell the development side so Production's tax setting can be turned on to match.

**Why it matters:** The checkout already correctly calculates 13% Ontario HST in the code, but
it is deliberately left switched off ($0 tax charged) in Production until you confirm
registration — charging tax without being registered, or not charging it when you should be,
are both real problems.

**Who is responsible:** You.

**Where to complete it:** This is a business/legal decision, not something done "in" any
dashboard — once decided, tell the development team so the setting can be updated.

**What information is required:** Your business's actual GST/HST registration status.

**How to confirm success:** The decision is recorded and the Production tax setting matches it.

**Blocks storefront deployment?** No — the site can go live with this still pending.
**Blocks payment activation?** Yes — real paid checkout should not turn on until this is settled.

---

## 3. Authorize the pending database updates (migrations)

**What needs to be done:** Give a real go-ahead to apply a batch of prepared, already-written
database updates (numbered 010 through 029) to the test/staging database first, then — after
they're confirmed working there — to the real Production database.

**Why it matters:** These updates add things like safer payment-retry handling, refund
tracking, and fulfillment status tracking. They've been written and reviewed but deliberately
not applied anywhere near real customer data without your explicit sign-off.

**Who is responsible:** You authorize; the development side applies them in the correct order.

**Where to complete it:** A conversation/approval with whoever is doing this work — not a
dashboard action on your part.

**What information is required:** Just your go-ahead. One of these updates (numbered 027) needs
its own separate, explicit yes — it's intentionally kept apart from the rest of the batch.

**How to confirm success:** You're told each update applied cleanly to the test database first,
then to Production, with no errors.

**Blocks storefront deployment?** No, for the test/staging side. Applying them to the real
Production database should happen before real payments are turned on.
**Blocks payment activation?** Yes.

---

## 4. Fix the real checkout error found this round (technical, needs database access)

**What needs to be done:** A real bug was found during this round's final testing: attempting
to complete a purchase on the test/staging site currently fails with "Couldn't start your order.
Please try again." The cause is known precisely — the test database's own API layer hasn't
noticed one already-added column (`orderNotes`) yet, and needs a one-line "reload my schema"
command run against it.

**Why it matters:** Until this is run, real checkout testing against the test/staging site
cannot succeed — this is blocking, not cosmetic.

**Who is responsible:** Whoever has direct dashboard/SQL access to the `mapleimprint-staging`
Supabase project (this round's own tools were not connected to that specific project, so this
could be identified but not applied).

**Where to complete it:** Supabase dashboard for the `mapleimprint-staging` project → SQL editor
→ run a schema-cache reload command (the development side can give you the exact one-line
command to paste).

**What information is required:** Access to that specific Supabase project.

**How to confirm success:** A test purchase on the staging site completes normally instead of
showing the "Couldn't start your order" message.

**Blocks storefront deployment?** No — this only affects the test/staging environment used for
verification, not the live site itself.
**Blocks payment activation?** Yes — real payment testing can't be trusted as complete until
this is fixed and re-tested.

---

## 5. Decide whether to re-run a fresh real-payment test before launch

**What needs to be done:** Decide whether you want a brand-new real (but harmless, sandbox-mode)
test payment run before the site goes live, or whether the last one — done several weeks ago,
before hundreds of other code changes — is good enough.

**Why it matters:** The last real sandbox payment test genuinely worked, but a lot of code has
changed since then. Nothing suggests it's broken, but it hasn't been re-proven against the
current version of the site.

**Who is responsible:** You decide; the development side runs it if you say yes.

**Where to complete it:** No action on your part beyond the decision itself.

**What information is required:** None beyond your decision.

**How to confirm success:** If you say yes, a fresh test order completes successfully and
you're shown the result.

**Blocks storefront deployment?** No.
**Blocks payment activation?** Recommended but your call — not a hard technical blocker.

---

## 6. Decide what to do about products with no photo yet

**What needs to be done:** 35 real supplier products (apparel/workwear items) currently show no
photo at all on the site. Decide whether to: source real photos for them, temporarily hide them
from the shop, or accept them as-is until photos are available. A separate spreadsheet
(`docs/reports/ROUND-6-PHOTOGRAPHY-RECONCILIATION.xlsx`) lists every one by name.

**Why it matters:** A product with no photo looks unfinished to a customer and may reduce
trust/sales for that item.

**Who is responsible:** You (business decision) — the development side can hide/show products
once you decide.

**Where to complete it:** Open the spreadsheet above, review the list, tell the development side
your decision per product (or as a group).

**What information is required:** Your decision; real photos if you choose to source them.

**How to confirm success:** The spreadsheet's list either has real photos attached or those
products are intentionally hidden, by your choice.

**Blocks storefront deployment?** No.
**Blocks payment activation?** No.

---

## 7. A loose end from an older report that can't be reconstructed

**What needs to be done:** Nothing urgent — this is disclosed so it isn't forgotten, not because
it needs action right now. An older report mentioned "3 of 52 products" might be using a generic
stand-in photo instead of their own. Which 3 products, specifically, was never written down
anywhere that still exists, and can't be reliably reconstructed now.

**Why it matters:** Low priority, but if you'd like it resolved, someone would need to look at
all 52 product pages by eye and judge which photos look generic versus product-specific.

**Who is responsible:** You, if and when you want this looked into further.

**Where to complete it:** N/A until you decide to pursue it.

**What information is required:** None right now.

**How to confirm success:** N/A.

**Blocks storefront deployment?** No.
**Blocks payment activation?** No.

---

## The order these naturally happen in

Items 1 and 2 first (they're yours alone, don't need the technical team). Item 3 next (your
go-ahead, their execution). Item 4 before item 5 (the checkout bug needs fixing before a fresh
payment test would mean anything). Items 6 and 7 can happen any time, independently of the rest.
Once 1-5 are genuinely done, the site can be deployed with payments still switched off, smoke-
tested, and only then — with one more explicit yes from you — switched on for real payments. The
full technical version of this sequence is in `docs/ROUND-6-RELEASE-PLAN.md`, if you ever want to
see the complete 12-step version your development team is following.
