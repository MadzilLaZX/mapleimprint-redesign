# Owner go-live actions

This is the short version. Everything here is also covered in more technical depth elsewhere in
`docs/`, but you shouldn't need to read any of that to know what to do next.

**Nothing below has been done yet.** No real setting has been changed, no real payment has been
taken, nothing has been deployed live. The website works correctly on a test version right now —
this document is what's left to turn it into the real, live site.

You will do these roughly in order. Some can happen in parallel — that's noted.

**2026-12-28 update:** everything below was re-checked after this round's work and is still
accurate — nothing here changed. One more small item worth knowing about alongside step 1 below:
before the real admin dashboard (order/quote management) can be used for real, someone needs to
set a real admin password in that environment — there's no step for this above because it's a
5-minute setup action, not a decision, but don't skip it before go-live. For the fuller current
picture across the whole project (not just go-live), see
`docs/round4b-whole-project-inventory-2026-12-28.md`.

---

## 1. Give Claude access to your real Supabase project

**What this is:** Supabase is the database that stores orders, quotes, and customer designs. Right
now Claude can only see the *test* copy of it. To go live, Claude needs to see the *real* one too —
but only to look at it and prepare it, not to go live on its own.

**What to do:**
1. Open your Supabase account (the one tied to `maple-imprint-catalogue`, your real project).
2. Ask Claude — in a **new conversation** — "which email is your Supabase connector using?" It
   will tell you.
3. In Supabase, go to your organization's **Team settings** and invite that email. Choose the
   lowest permission level offered (sometimes called "Developer" or similar) — not "Owner" or
   "Admin."
4. Once that person/account accepts, start a **new conversation** with Claude and ask it to list
   your Supabase projects. It should now see both the test one and the real one.

**You don't need to paste any password or key anywhere for this.**

---

## 2. Tell Claude (and your accountant) about sales tax

**What this is:** The site currently charges **$0 tax** on every order, on purpose, because nobody
has confirmed whether the business is registered to collect GST/HST yet.

**What to do:** Ask your accountant: "Are we registered to collect GST/HST? If we sell to Quebec,
are we registered for QST too?" Tell Claude the answer. That's it — the tax *rate* is already
correct in the code; this is purely a yes/no fact Claude needs from you.

**If you don't know yet:** That's fine — you can launch with $0 tax as a deliberate, temporary
choice and turn it on later. Just don't let it stay unconfirmed indefinitely.

---

## 3. Measure one box (for real shipping rates)

**What this is:** Right now, every order shows "Request a Shipping Quote" instead of a real price,
because no one has measured a real shipping box yet.

**What to do:** Pick one product you sell often. Pack it the way you actually would. Measure the
box with a tape measure (length, width, height) and weigh it on a kitchen scale. Tell Claude the
numbers. (Full step-by-step, if you want it: `docs/packaging-measurement-worksheet.md`.)

**Also check:** Log into your Chit Chats account and confirm the return address on file there
matches your real shipping location. If it doesn't, tell Claude which one is correct.

**If you don't have time right now:** You can launch with free shipping as a deliberate, temporary
choice, same as tax.

---

## 4. Confirm your Square account is set to "production," not "test"

**What this is:** Your payment processor (Square) has a "test mode" and a "real mode." The site
needs to be pointed at real mode before it can take real payments.

**What to do:**
1. In Square's own dashboard, confirm your webhook (a notification Square sends when someone pays)
   is turned on and pointed at the right address.
2. Tell Claude you've confirmed this — Claude cannot read this value itself (it's deliberately
   kept hidden/encrypted), so it needs your confirmation.

---

## 5. What Claude does next, once 1–4 above are far enough along

Once you've granted Supabase access (step 1) and shared whatever you know from steps 2–4, Claude
will, **each as its own step you can watch and approve**:

- Look at the real database (read-only) to confirm what's already there.
- Apply the website's database updates to the real database.
- Set the real connection details in the hosting dashboard.
- Switch customer file storage from "anyone with the link can see it" to "only the right person
  can see it," then double-check that worked.
- Tell you exactly when it's ready for the one real test payment (step 6 below).

You don't need to do anything technical for this part — just say "go ahead" when you're ready for
Claude to start, and "stop" any time you want to pause.

---

## 6. Approve and do one real test payment

**What this is:** The single moment real money moves, to prove everything works before customers
start using it for real.

**What to do:** When Claude says everything else is ready, place one small order yourself with a
real card — something you can easily get refunded. Check that the amount charged is correct, you
get a confirmation email, and the order shows up correctly. Then refund it yourself through
Square's dashboard.

**This step requires your direct, in-the-moment "yes, do it now"** — not a standing approval from
earlier.

---

## 7. Give final sign-off

Once step 6 passes, the last thing needed is you saying "launch it." After that, Claude deploys
the real site and the business is live.

---

## If you want to launch sooner, with known gaps

You can skip ahead on tax (step 2) and shipping (step 3) and launch with $0 tax and free shipping
as a deliberate choice — turn them on properly later, each as its own small, separate change. You
cannot skip steps 1, 4, 5, 6, or 7 — those are what make the site actually work for real
customers and real payments.

---

## Questions you might have

**"Do I need to know how any of this works technically?"** No. Everything above is phrased as
what to do, not how the code does it. If you want the technical detail behind any step, ask
Claude, or see `docs/final-production-launch-package.md`.

**"What if I make a mistake?"** Every step above is either reversible (settings, env vars) or has
a specific recovery plan already written (`docs/final-production-launch-package.md` section 12).
Nothing here is a one-way door except step 6's real charge — and that one gets refunded
immediately as part of the same step.

**"How do I know what's actually done vs. just planned?"** Ask Claude to run the launch gate
check (`node --env-file=.env.local scripts/launch-gate.mjs`), or just ask "what's actually
verified right now?" — it will tell you plainly what's confirmed, what's blocked on you, and what
hasn't been checked yet, not an inflated percentage.
