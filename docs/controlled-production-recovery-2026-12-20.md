# Controlled production recovery — execution report

Executed the four explicitly authorized actions from "MAPLE IMPRINT | CONTROLLED PRODUCTION
RECOVERY." Every action below was verified before and after, nothing outside the four authorized
items was touched, and no migration was applied.

## 1. SUCCESSFULLY COMPLETED ON PRODUCTION

**Production deployment: `56eb3d2` → `dpl_HacijcagNzYe6CDGazFptfK9uKjF`, READY.**
Aliased to `mapleimprint.ca`, `www.mapleimprint.ca`, and the default `.vercel.app` domains.

1. **`design-uploads` bucket secured.** Confirmed project identity first (`ovqkwedpwmuusnijbxro`
   = `maple-imprint-catalogue`, `ACTIVE_HEALTHY`, matches your stated project exactly). Found the
   real gap was bigger than "public bucket flag": an unrestricted `public_read_design_uploads`
   policy on `storage.objects` (`roles: {public}`, no scoping at all) meant the bucket-level flag
   alone wouldn't have closed the exposure. Per the existing cutover doc, every legitimate read
   already goes through signed URLs via the service-role client (which bypasses this policy
   entirely), so the policy served no function — dropped it, then set `public = false`.
   **Verified**: a direct unauthenticated fetch of a real stored file now returns `400` (was `200`
   before); the only remaining policy on the bucket is the session-scoped anon `INSERT` (uploads
   still work); zero new entries in Supabase's own security advisories. Checked available access
   logs (last 24h window, the only window the platform exposes) — 4 storage-log entries total,
   no evidence of bulk/scripted access in that window; cannot rule out activity before that window,
   platform log retention doesn't go further back. No file was moved, deleted, or overwritten.
2. **`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` set in Vercel Production.**
   Re-verified project identity immediately before setting (JWT `ref` claim independently confirms
   the anon key is bound to `ovqkwedpwmuusnijbxro`, not any other project). Both scoped to
   `target: ["production"]` only — confirmed via each creation call's own response. No existing
   variable was touched or overwritten.
3. **`www.mapleimprint.ca` connected and redirecting.** DNS re-checked immediately before acting —
   unchanged from last report, still a plain CNAME to the apex, so no DNS change was needed or
   made. Added the domain to the project with a 308 redirect to `mapleimprint.ca`. **Verified
   directly**: `https://www.mapleimprint.ca/` now returns a valid HTTPS response (no certificate
   warning), `308` status, `Location: https://mapleimprint.ca/`; a path+query test
   (`/shop?sort=price-asc`) redirects to the identical path+query on the apex — nothing is lost, no
   loop. Email/MX/SPF/DKIM/DMARC records were never touched (this was purely a Vercel-side domain
   claim).
4. **The four reviewed commits deployed.** Pre-deploy checklist, each item concretely verified
   (not assumed) immediately before pushing: exact diff re-confirmed as a clean fast-forward (no
   surprise commits), full regression re-run on this exact commit (738/738 tests, clean typecheck,
   clean lint, **a fresh `npm run build`**), the env vars set above are Production-scoped only,
   `createAdminClient()`'s fail-closed behavior re-confirmed via its own test suite, and Vercel's
   standard deployment history keeps the prior deployment (`26fce09`) available as an instant
   rollback target. Pushed to `master`, deployment built and went `READY`.

**Post-deploy verification on the live site (read-only — no persistent writes against Production,
per your instruction):**
- Homepage: `200`, new WebP logo files confirmed served, zero console errors (Lighthouse,
  3 runs).
- Instagram link: confirmed gone from the live footer HTML.
- `www` redirect: confirmed live and correct (above).
- ALLPRO product page: "Customize This Product" button present and correctly labeled; the only
  console errors present are the pre-existing, already-documented S&S Activewear CDN 403s
  (unrelated to anything this round touched).
- **Performance, real Production domain, 3 runs**: Performance 74–93, **LCP 2.5–3.1s** (one run
  landed exactly on the 2.5s target). This is measured against the real domain with its real CDN
  caching, not Preview — meaningfully better than the 5.0–5.7s this was at before today's fixes.
  Accessibility/Best Practices/SEO all 100.
- **Not tested**: actually clicking Customize through to a created design project. Per your
  instruction to keep persistent-write tests off Production, I did not trigger a real
  `POST /api/studio` against the live site. See §4 for what this means practically.

## 2. COMPLETED ON DEVELOPMENT

Nothing new beyond what was already reported and deployed in §1 — all four commits from the prior
report are now live. `checkout-square-payments` and `master` are in sync at `56eb3d2`.

**One important finding from this round's own build log**, not previously known: the Production
build log shows `SUPABASE_SERVICE_ROLE_KEY ... OK ... SET` — **this secret was already present in
Vercel**, not missing as the prior report assumed (that report could only see variable *names*
scoped to Production, never values; this is the first time its actual presence was confirmable,
via the build gate's own pass/fail output, not by reading the value). This means all three
Supabase credentials are now live together, which should restore Customize considerably more fully
than previously expected (upload/freeze/export use the admin client, which can now initialize) —
but see the urgent item in §4 below before treating this as fully safe.

## 3. READY FOR MY APPROVAL — the database migration plan

**Not applied. No Production migration was run.** This plan comes from directly querying
Production's actual current schema (tables, columns, functions, grants) and diffing it against
every migration file in `supabase/migrations/`, not from assuming Production matches staging.

**Already compatible, no action needed** (confirmed via direct query — either already applied under
different names, or purely additive and already satisfied): migrations `001`–`006`, `008`. Every
target column/table these touch already exists in Production.

**Genuinely missing, additive only, low risk** — these can be run as one batch:
- `010` — `ChitChatsShippingQuote` table (confirmed absent)
- `015` — `MapleOrderShippingQuote` table (confirmed absent)
- `018`, `019`, `022` — indexes and conditional-UPDATE logic only, no new objects
- `024` — `RateLimitBucket` table + `check_rate_limit()` function (confirmed absent)
- `025` — `FormSubmissionIdempotency` table (confirmed absent)

**Requires careful, strictly sequential application — the real risk in this plan**: `007` → `009`
→ `012` → `013` → `014` → `016` → `017` → `020` → `021` → `023` → `026` → `027`. These repeatedly
redefine the same two functions (`mark_order_paid_and_sync_attempt`,
`transition_order_fulfillment_status`) and introduce a third (`record_order_refund`) across
several signature changes. **Confirmed directly**: Production's current
`mark_order_paid_and_sync_attempt` has the exact 4-argument signature `007` defines (from its own,
independently-evolved lineage — Production was never actually on this repo's tracked migration
history at all, which explains why its migration list never matched these filenames), and
**confirmed the exact already-known risk**: this function currently has **no search_path pinned**
(a live security advisory finding) — exactly what `020` fixes, but only `020` running in its
correct position after `013`'s signature change. Each of these files already contains its own
explicit `drop function` + `revoke`/`grant` statements (written with this exact overload-grant
hazard in mind), so running them in their existing file order is the correct, intended sequence —
not something to reorder or batch differently. No destructive statement exists in this entire
range (no table or column is ever dropped, no data is ever deleted) — the only `DROP` statements
are `drop function if exists` immediately followed by recreating that same function.

**Recommended execution order**: `010, 015, 018, 019, 022, 024, 025` (batch, low-risk) can run
together; then `007, 009, 012, 013, 014, 016, 017, 020, 021, 023, 026, 027` one at a time, with a
grant/signature check after each (exact query I'd use: `select pg_get_function_identity_arguments(oid), proconfig from pg_proc where proname = '<name>'` — already how I verified Production's
current state).

**Backup/rollback status — genuinely unverified, needs your confirmation before this runs**:
I have no confirmed evidence of Production's Supabase backup configuration (Settings → Database →
Backups is a dashboard-only view I can't check). This is real customer data (278 design projects,
a handful of real-looking orders/payments) — I'd want that confirmed before 20 migrations run
against it, even ones I'm confident are safe.

**My recommendation**: approve the low-risk batch now; hold the sequential function chain for a
separate go/no-go once backups are confirmed.

## 4. REQUIRES YOUR DIRECT INVOLVEMENT

**Most urgent — a real, if narrow, financial-safety gap created by today's deploy.** Now that all
three Supabase credentials are live, `/api/checkout/pay` can reach further than before. A
**fresh** page load is safe: today's deployed frontend always sends `checkoutAttemptId`, that
lookup runs *before* any Square call, the column doesn't exist in Production yet, so the query
fails cleanly and the route returns a 502 before any money moves — confirmed by reading the route's
actual code path, not assumed. The **residual risk** is a customer with a browser tab left open
from before today's deploy, whose cached JS might not send `checkoutAttemptId` at all — that
request would skip the safety check and proceed toward a real Square charge against a database
still missing refund/fulfillment tracking. Two options, either is a one-line change:
  - Apply migration `011` alone right now (`alter table "MapleOrder" add column if not exists
    "checkoutAttemptId" text null;` + one partial unique index — purely additive, zero data risk,
    closes this specific gap completely), or
  - Set `CHECKOUT_DISABLED=true` in Vercel Production as an immediate blunt stopgap until the full
    migration batch runs.
  I did not do either without asking — both are outside today's four explicitly authorized items.
  **Tell me which you'd prefer and I'll execute it immediately.**
2. **Confirm Production Supabase backups are enabled and recent** (Settings → Database → Backups
   in the Supabase dashboard for `maple-imprint-catalogue`) before I run any part of §3's migration
   plan.
3. **Approve §3's migration plan** (the low-risk batch, and separately the sequential function
   chain) — exact commands ready, nothing executed yet.
4. **Confirm the 278 existing DesignProject rows / handful of orders in Production are genuine
   past use, not stale test data** — I only counted rows, never read their contents, and won't
   either way, but you'd know which this is.
5. Unchanged from every prior report: your real Instagram handle (or confirm there still isn't
   one), GST/HST registration confirmation, one real shipping-box measurement, and confirming
   Square's own dashboard is in production mode with its webhook enabled.
6. A live, real click-through of Customize on the actual site (not something I'll do against
   Production myself, per your instruction) would be the most direct confirmation that the
   service-role key's value is correct for this exact project, not just present.

## Commits and changes this round
```
(no new commits — this round applied Production configuration only: Vercel env vars,
 Vercel domain, and one Supabase bucket/policy change, all described above)
```
Previously-pushed commits now live on `master`/Production: `54b9d7c`, `f6d1430`, `e73f9c8`,
`60a7d4f`, `56eb3d2`.
