# Authorized supplier image resources — Phase 1.2/1.3 research (2026-12-23)

**Most of this investigation was already done, exhaustively, earlier today** — see
`catalogue-engine/OUTREACH_DRAFTS.md` (its UPDATE 1–4 sections, all dated 2026-12-22/23). That
file already:
- Confirmed SanMar's `media.sanmarcanada.com` 403 is a genuine CloudFront referer-based hotlink
  block (reproduced live, with/without a `Referer` header).
- Found and documented SanMar's **Media Content 1.1/1.2 PromoStandards service** (`getMediaContent`)
  as the single most promising untried, already-standards-based path — separate from the Bulk Data
  service this project already has working credentials for.
- Confirmed S&S Activewear's own dealer REST API returns image fields that point at the *same*
  blocked CDN — a dead end, not a new workaround to try.
- **Major correction already made**: traced the S&S/Cloudflare 403 to error code 1009
  ("country/region banned"), confirmed the testing environment's own IP resolves to Bangladesh —
  this is very plausibly NOT a real restriction on Canadian traffic at all. Code was already
  corrected (S&S removed from the proactive suppression list) — and my own Phase 1.1 inventory
  this round independently confirms the result: all 1,065 S&S-sourced products now resolve.
- Drafted ready-to-send outreach emails for SanMar, S&S, and Joto — **not sent**, awaiting owner
  approval, per standing instructions.

This document adds only what's genuinely new since that file was last updated, per "do not restart
previously exhausted investigations without a meaningful reason."

## New finding 1: SanMar's Media Content credentials may be self-service, not EDI-ticket-only

`SanMarConnector.ts`'s header comment (and the outreach draft built on it) assumed the Media
Content service needs "its own password issued by SanMar's EDI team." Public documentation search
today turned up a more specific, and more useful, detail: SanMar's own Web Services Integration
Guide states the `getMediaContent` call authenticates with a **SanMar.com username and password**
— the same kind of credential created via **`https://www.sanmar.com/signup/webuser`**, a
self-service signup page — not necessarily a special EDI-issued secret at all.

**This is disclosed, not confirmed** — I could not independently verify it by fetching either the
signup page or the integration guide PDF myself; both returned HTTP 403 from this environment,
consistent with the exact same access pattern already documented for sanmar.com generally (see
the outreach draft's own findings on this). This is worth the owner personally checking from a
real Canadian browser session, since it's plausibly much faster than waiting on an EDI team
response:

**Exact action for the owner to try** (read-only, no risk — just checking what an account already
allows): log into `sanmar.com` with the existing SanMar Canada wholesale account (or create a
`sanmar.com` web user via the signup page if the existing EDI/Bulk Data credentials are separate,
which `SanMarConnector.ts`'s own header says they are), and see whether that login can reach
`https://ws.sanmar.com:8080/promostandards/MediaContentServiceBinding?wsdl` with the resulting
SanMar.com username/password. If it works, this could unblock SanMar images without waiting on a
support ticket at all. If it doesn't, the existing outreach draft's question 1 to SanMar's
integrations team is still the right fallback.

## New finding 2: manufacturer-direct image libraries — a different relationship than the distributors

Phase 1.2 specifically asks about manufacturer-provided libraries, distinct from SanMar/S&S (who
are *distributors* reselling garments from brands like Gildan, Next Level, Bella+Canvas, etc.).
Public search found that Bella+Canvas's own site (`bellacanvas.com`) advertises downloadable
wholesale/marketing resources directly. **Not independently verified further this round** — I did
not confirm licensing terms, whether this includes full per-colour product photography (vs. just
marketing/lifestyle imagery), or whether it would require a separate Bella+Canvas account distinct
from the SanMar/S&S wholesale relationship. This is a genuinely different angle from everything in
the existing outreach draft and worth a dedicated follow-up pass — flagged here, not pursued
further to stay within this round's scope, since the SanMar Media Content lead (finding 1) is
better-evidenced and higher-leverage (it would fix 669 products in one credential, vs. researching
each manufacturer brand individually).

## New finding 3: no accidentally-disconnected legitimate photography exists in repo history

Checked (`git log --all --diff-filter=D --name-only` across every `.jpg/.jpeg/.png/.webp`, every
branch): **zero product-photo files have ever been deleted from this repository's history** —
every file deletion found was a screenshot, logo, or icon, not product photography. This closes
the "removed or disconnected accidentally" angle from Phase 1.2 cleanly: there is nothing to
recover from history, because nothing like this was ever committed and later removed. The
architecture has never self-hosted product images at all — every product image reference has
always been a direct URL to a supplier's own CDN.

## Self-hosted image library feasibility (DigitalOcean) — storage & bandwidth estimate

**Current state**: 18,618 unique image URLs across the whole catalogue (1,946 products, avg ~9.7
images/product — mostly per-colour front/back pairs). All currently referenced directly from
supplier CDNs; none hosted by Maple Imprint today.

**Storage, if every unique image were downloaded, converted to WebP, and self-hosted** (same
`sharp`-based conversion already used for the two static logo assets, which achieved 88–90%
reduction at quality 92 — real product photos won't compress quite that well since logos are flat
vector-like art, but a conservative real-world product-photo WebP at e-commerce display size is
well-documented to land in the 40–120KB range):

| Scenario | Per-image avg | Total (18,618 images) |
|---|---|---|
| Single size, conservative (120KB) | 120KB | **~2.2 GB** |
| Single size, typical (80KB) | 80KB | **~1.5 GB** |
| 3 responsive sizes (thumb/medium/large, ~225KB combined) | 225KB | **~4.2 GB** |

Even the most generous scenario (4.2GB) is trivial for DigitalOcean Spaces (object storage),
whose base tier starts at 250GB storage + 1TB outbound transfer for $5/month — this catalogue's
image library would use under 2% of that base tier's storage allowance.

**Bandwidth — cannot be estimated from real traffic data**: Vercel Web Analytics is not currently
enabled on this project (confirmed via a live API check — `web_analytics_not_enabled`), so there is
no real visitor/pageview baseline to calculate from. I did not enable it myself (a project-setting
change beyond this round's scope, and it would only start collecting data going forward, not
retroactively). Presenting bandwidth as a formula instead of a fabricated number:

```
Monthly egress ≈ (monthly unique visitors) × (avg product-page views/visit) × (avg images/page) × (avg image size)
```

For illustration only (NOT real traffic data — order-of-magnitude sanity check that this is
cheap regardless of traffic level): at 10,000 monthly visitors, 5 product pages/visit, 3 images/
page, 80KB/image → ≈ 12GB/month egress — still far under even the base Spaces tier's 1TB
allowance. Bandwidth is very unlikely to be the constraint; recommend enabling Vercel Web
Analytics (a reversible, low-risk Pro-plan feature, separately authorizable) to replace this
formula with real numbers once there's appetite to actually build this.

**Recommendation**: self-hosting is clearly feasible on the existing DigitalOcean infrastructure
from a pure storage/bandwidth standpoint — the real blocker is licensing (Phase 1.2's core
question), not infrastructure capacity. Once SanMar/S&S explicitly confirm redistribution rights
(the outreach draft already asks this directly), the import pipeline described in
`docs/image-inventory-2026-12-23.md` and the existing `scripts/image-import/` tooling are the
right foundation to build the actual download-optimize-host-serve pipeline on — not a new system.

## Do-not-cross lines respected this round

No supplier website was scraped beyond normal public-documentation page requests (all 403s were
left as 403s, not worked around). No email was sent. No credentials were requested, fabricated, or
assumed to exist. No image was downloaded, cached, or rehosted without confirmed authorization.
