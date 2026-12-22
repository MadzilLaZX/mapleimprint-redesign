# Supplier outreach drafts

Ready-to-send drafts for the outreach items in `README.md`'s "What I need from you" list. Copy,
adjust names/tone as needed, and send from whoever holds the wholesale account with each supplier
(these questions typically need to come from the account holder, not a third party). Fill in the
`[brackets]` before sending.

**STATUS (2026-12-23): still NOT sent — still awaiting the owner's explicit approval to send.**
**Drafts 1 (SanMar) and 2 (S&S) below are the current, short, final versions** — each supplier's
earlier split drafts (generic API access + image-specific) have been consolidated into one, since
we already hold working API access to both suppliers' primary integrations and a second "please
grant us access" email would be redundant and confusing. See UPDATE 4 below for the single most
important correction behind this revision.

**UPDATE (2026-12-22):** re-verified the referer-based block live, today, against both suppliers
(not relying on the November evidence alone) — still reproduces exactly: `media.sanmarcanada.com`
returns 200 with no referrer and 403 specifically when `Referer: https://mapleimprint.ca/` is set;
`cdn.ssactivewear.com` returns 403 regardless. Also checked both suppliers' own publicly-promoted
image resources directly:
- SanMar's Image Library (linked from sanmarcanada.com as "thousands of downloadable assets...
  available in both high and low resolution") sits behind a login at `sanmarcanada.com/imglib` —
  its public landing page doesn't state usage/reseller terms, so draft **1a** below now asks
  specifically whether our existing wholesale account already has Image Library access and, if so,
  what its terms actually say about e-commerce display and rehosting.
- S&S's marketing/image-library pages (`en-ca.ssactivewear.com/marketing/imagelibrary` etc.) return
  403 to a plain, unauthenticated browser-style request — indistinguishable from here as either an
  account-login wall or their CDN's own bot-management (the same Cloudflare signature already seen
  on their image CDN). Draft **2a** now asks S&S directly which of those it is and how an
  authorized account actually reaches that resource.

**UPDATE 2 (2026-12-22):** checked our own ALREADY-BUILT, ALREADY-VERIFIED supplier API connectors
(`catalogue-engine/src/integrations/suppliers/`) for an existing authorized image path before
writing this off as "only the supplier can fix it" --

- **S&S Activewear: confirmed, in writing in our own connector's verification log
  (`ssactivewear/README.md`, written 2026-08-02 against the live authenticated API), that
  `colorFrontImage`/`colorBackImage` are just relative paths served from
  `https://cdn.ssactivewear.com/` -- the exact same hotlink-blocked host, even for images returned
  by the authenticated dealer API. **Our own real dealer account's API gives zero image-delivery
  relief** -- this isn't a new workaround to try, it's already a dead end, confirmed by our own
  prior work, not assumed.
- **SanMar: a genuinely promising, not-yet-tried path exists.** `SanMarConnector.ts`'s own header
  comment (written after reading SanMar Canada's official 77-page PromoStandards Integration
  Guide) documents a **Media Content 1.1/1.2 service (`getMediaContent`)** -- a dedicated,
  standards-based API for retrieving official product images, separate from the Bulk Data service
  we already have working access to. It requires its own password issued by SanMar's EDI team
  (confirmed NOT the same credential as our existing Bulk Data access) -- which has never been
  requested. This is the single most concrete, already-identified lead for a real fix, and draft
  **1a** below now leads with it. Separately unconfirmed either way: whether Bulk Data's own
  `row.image` field (used today for SanMar's regular catalogue sync) happens to point at
  `media.sanmarcanada.com` or somewhere else -- no live sample was available to check without
  spending that account's once-per-day Bulk Data quota, which wasn't spent without the owner's
  go-ahead.

**UPDATE 3 (2026-12-23):** investigated S&S Activewear Canada's OWN dedicated PromoStandards Media
Content 1.1.0 service (the owner found this independently -- a distinct subdomain from the REST
API this project already integrates with):
- Documentation host: `https://promostandards-ca.ssactivewear.com/`
- Media Content endpoint: `https://promostandards-ca.ssactivewear.com/mediacontent/v1/mediacontentservice.svc`

Both return HTTP 403 to a plain, unauthenticated request with a normal browser user-agent --
confirmed directly via curl, the same signature already seen on S&S's main marketing pages. **This
is a real, distinct, SOAP/PromoStandards-standard service, separate from the plain REST
`/v2/products/` endpoint this project's `SSActivewearConnector.ts` already uses** -- unlike that
REST endpoint (confirmed to just return pointers to the same blocked CDN), this dedicated Media
Content service is specifically designed for structured, authorized media retrieval and has never
been tried.

**UPDATE 4 (2026-12-23) -- MAJOR CORRECTION, re-read before sending anything:** the owner correctly
flagged that the S&S CDN's error ("error code: 1009") is Cloudflare's own documented code for
**"Access Denied: Country or region banned"** -- not hotlinking, not bot management, not a WAF
rule. Re-verified live: this testing environment's outbound IP resolves to Dhaka, Bangladesh, and
the `CF-RAY` header on a fresh 403 from `cdn.ssactivewear.com` ends in `-DAC` (Cloudflare's own
airport code for the Dhaka point of presence that evaluated the block). The SAME signature (error
1009, `-DAC`) came back from `promostandards-ca.ssactivewear.com`'s documentation page AND its
Media Content endpoint -- so that page is almost certainly NOT behind an account login as earlier
assumed; it's the identical country-level block. **Every prior "S&S is blocked" finding, by any
session, was tested from outside North America -- never from Canada.** It's very plausible this
block doesn't apply to Canada at all (a supplier blocking its own home wholesale market would be
unusual). Application code has already been corrected accordingly: `cdn.ssactivewear.com` is no
longer proactively treated as broken -- a real customer's browser now always attempts it, with the
existing graceful fallback catching only genuine per-request failures. SanMar's block is unaffected
by this correction -- it's a structurally different mechanism (Amazon CloudFront, not Cloudflare;
triggered by the Referer header specifically, not by source location -- confirmed by testing with
and without a Referer from the exact same source).

Both outreach drafts below are rewritten accordingly: shorter, nothing asked for that's already
held, and the S&S draft now asks directly whether the block is geography-related and whether the
existing dealer API key already covers the Media Content service, rather than assuming either way.

**UPDATE 5 (2026-12-23) — a possible shortcut worth trying BEFORE sending draft 1:** SanMar's own
public Web Services Integration Guide (search-engine-indexed text; the guide PDF itself and
`sanmar.com/signup/webuser` both return 403 from this environment, so this is disclosed, not
independently confirmed) states that `getMediaContent` authenticates with an ordinary **SanMar.com
username and password** — the same kind of account created via a self-service signup page — not
necessarily a special EDI-issued secret as this file previously assumed. **Exact action for the
owner, zero risk, before sending anything**: log into `sanmar.com` with the existing wholesale
account (or create a `sanmar.com` web-user account via its signup page if that's separate from the
Bulk Data/EDI credentials — `SanMarConnector.ts`'s header says it is), and try reaching
`https://ws.sanmar.com:8080/promostandards/MediaContentServiceBinding?wsdl` with those exact
credentials. If that works, SanMar images could be unblocked without waiting on a support ticket
at all. If it doesn't, draft 1 below is still the right fallback question. See
`docs/supplier-image-resources-2026-12-23.md` for the full writeup.

---

## 1. SanMar — product image access (ready to send — see STATUS above)

**SUPERSEDED/CONSOLIDATED (2026-12-23):** the original two-draft split (#1 generic API access,
#1a image-specific) is merged into one here — we already have real, working Bulk Data access
(customer [account number]), so a generic "please give us API access" email would be redundant.
This is now a short, single, image-focused request to the same contact.

**To:** sanmarintegrations@sanmar.com
**Subject:** Product image access — Media Content service + embedded display rights

> Hi SanMar Integrations team,
>
> We're Maple Imprint Ltd. (SanMar Canada account [account number]), already using your Bulk Data
> service for catalogue sync. Two questions specifically about product photography:
>
> 1. **Your Integration Guide documents a Media Content 1.1/1.2 service (`getMediaContent`) that
>    needs its own EDI-issued password, separate from our Bulk Data credentials. Could you issue
>    us that credential?** This looks like the most direct, already-standards-based path to real
>    product photography for our site and our Design Studio product previews.
> 2. Separately: embedding a `media.sanmarcanada.com` image on our own site returns HTTP 403 from
>    CloudFront, even though the identical URL loads fine opened directly. **Are we authorized to
>    display SanMar product images on our e-commerce site, and may we cache/rehost them on our own
>    infrastructure** so we're not dependent on live hotlinking? Happy to credit SanMar however
>    required, and to limit this to products we actually carry.
>
> Thank you,
> Maple Imprint Website Development Team

---

## 2. S&S Activewear — product image access (ready to send)

**SUPERSEDED/CONSOLIDATED (2026-12-23):** we already have real, working dealer API access
(account C05087). The prior drafts also assumed the 403 was hotlink/bot-related; it's since been
traced to Cloudflare error 1009 ("country or region banned"), tested only from outside North
America — genuinely unknown whether this affects Canada. This draft asks that directly instead of
assuming either way, and drops every redundant "please grant us API access" question.

**To:** via your S&S account rep, or through the contact options at `ssactivewear.com/marketing/edi`
**Subject:** Product image access — geo-restriction check + Media Content service

> Hi [rep name / S&S team],
>
> We're Maple Imprint Ltd. (wholesale account [account number]), already using your REST API
> (`api-ca.ssactivewear.com`) for catalogue sync. Two questions specifically about product
> photography:
>
> 1. Embedding a `cdn.ssactivewear.com` product image on our own site returns HTTP 403 — the
>    response body is Cloudflare's "error code: 1009," which Cloudflare documents as a country/
>    region-based access restriction, not a hotlinking or bot-management block. **Could you
>    confirm whether Canada (where our actual customers are) is affected by this, or whether this
>    is unintentional?**
> 2. We also found `promostandards-ca.ssactivewear.com` documents a PromoStandards Media Content
>    1.1.0 service, separate from the REST API above, but it returns the same error when we try to
>    reach it. **Does our existing dealer API key already cover this service, or does it need
>    separate credentials — and either way, could you point us to real documentation or issue
>    access?** We'd use this for real product photography on our site and our Design Studio
>    product previews, and would also appreciate explicit confirmation that we may cache/rehost
>    your product images on our own infrastructure, crediting S&S however required.
>
> Thanks for your help!
>
> [Your name]
> Maple Imprint Ltd.
> [phone / email]

---

## 3. Joto Imaging Supplies — data feed / integration options

**To:** your Joto account contact (their site looks like it doesn't have a public developer API,
so this is a direct conversation, not an API signup)
**Subject:** Product data feed / catalogue sync options — Maple Imprint account

> Hi [contact name],
>
> We're setting up a system to keep our website's product catalogue in sync with your inventory
> and pricing. Since we didn't find a public API for this, we wanted to check directly:
>
> 1. Do you offer any kind of product/pricing/inventory data feed (CSV, XML export, EDI, etc.) to
>    wholesale accounts?
> 2. If not, what's the best way to keep our catalogue reasonably current — a periodic manual
>    export, or something else you'd recommend?
> 3. Are we permitted to download and use your product images on our own website under our
>    wholesale account? (see also #4 below)
>
> Thanks for your help!
>
> [Your name]
> Maple Imprint Ltd.
> [phone / email]

---

## 4. Image redistribution rights — reusable for any supplier not already covered above

Use this if a supplier's response to the above doesn't already answer it, or send standalone.

> Quick question about product images: under our wholesale account, are we permitted to
> download, cache, and display your product images on our own website/CDN? We want to make sure
> we're respecting your image usage terms before doing this at scale — happy to credit/attribute
> however you require.

---

## Notes for whoever sends these

- These went out as drafts, not sent — nothing has been emailed on your behalf.
- Drafts 1 and 2 are each already the single, consolidated version for that supplier — no separate
  "generic API access" email needed, since we already hold working API access to both.
- Once you get responses (credentials, API docs, confirmed rate limits, image rights answers),
  paste them back and the actual connector implementation can start — see
  `src/integrations/suppliers/_template/README.md` for exactly what happens next once access
  exists.
- Never paste raw API keys/passwords into a chat thread if you can avoid it — describe what you
  have and where it's stored, and it can be wired into `.env` from there without needing to see
  the raw secret directly in conversation.
