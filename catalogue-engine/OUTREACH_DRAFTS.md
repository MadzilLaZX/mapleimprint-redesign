# Supplier outreach drafts

Ready-to-send drafts for the outreach items in `README.md`'s "What I need from you" list. Copy,
adjust names/tone as needed, and send from whoever holds the wholesale account with each supplier
(these questions typically need to come from the account holder, not a third party). Fill in the
`[brackets]` before sending.

**STATUS (2026-12-22): still NOT sent — still awaiting the owner's explicit approval to send.**
For the image-access problem specifically, **1a** (SanMar) and **2a** (S&S) are the two drafts to
actually send — both now explicitly ask about (a) whether authorized resellers/wholesale accounts
may display the supplier's product images on their own e-commerce site at all, and (b) explicit
permission to cache/rehost those images on Maple's own infrastructure/CDN, so there is no live
hotlinking dependency going forward either way the supplier answers. See each draft's own header
for what prompted it and exactly what evidence it cites.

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
confirmed directly via curl, the same signature already seen on S&S's main marketing pages (not
distinguishable from here as an account-login wall vs. their own bot-management). This genuinely
could NOT be checked further from this environment: it requires either real dealer credentials
(this machine doesn't have `catalogue-engine/.env` populated) or a real browser session logged
into the account, neither of which is something to attempt without the owner's direct involvement.
**This is a real, distinct, SOAP/PromoStandards-standard service, separate from the plain REST
`/v2/products/` endpoint this project's `SSActivewearConnector.ts` already uses** -- unlike that
REST endpoint (confirmed to just return pointers to the same blocked CDN), this dedicated Media
Content service is specifically designed for structured, authorized media retrieval and has never
been tried. It is the most promising untried S&S-side lead found so far, now added as the lead
question in draft **2a** below, alongside SanMar's equivalent (untried) Media Content 1.1/1.2 ask
in draft **1a**.

---

## 1. SanMar — integration access (send first, per the research findings)

**To:** sanmarintegrations@sanmar.com
**Subject:** Web Services / API integration access — Maple Imprint (SanMar Canada account)

> Hi SanMar Integrations team,
>
> We're Maple Imprint Ltd., an Ottawa-based custom printing and promotional products company
> with a **SanMar Canada** wholesale account ([account number]). We're building an internal
> system to sync your product catalogue, pricing, and inventory into our own website, and would
> like to set up API access.
>
> A few questions to get started:
>
> 1. Does your Web Services Integration Guide / PromoStandards program apply the same way to
>    **SanMar Canada** accounts, or is there separate onboarding for Canada?
> 2. What's the process to get UAT (test) environment access before moving to production?
> 3. Which services are we able to access — Product Info, Pricing, Inventory, and Purchase
>    Ordering are all of interest; PromoStandards Product Data / Inventory / Order Shipment
>    Notification as well if supported for our account.
> 4. Are there rate limits or usage guidelines we should design around?
>
> Happy to hop on a call if that's easier. Thanks!
>
> [Your name]
> Maple Imprint Ltd.
> [phone / email]

---

## 1a. SanMar — product image access (ready to send, NOT yet sent — see STATUS above)

Raised after real browser evidence showed a `media.sanmarcanada.com` product image loading fine
via direct navigation but returning `403 Forbidden` (CloudFront-generated, `X-Cache: Error from
cloudfront`) when the exact same URL is requested as an embedded `<img>` from our deployed site —
a plain, unauthenticated, no-referrer request to the same URL returns `200 OK`. That pattern
(works with no/foreign referrer, fails when the referrer is our actual site) is the classic
signature of referer-based hotlink protection on SanMar's CDN. We have **not** tried varying
request headers ourselves to confirm the exact rule — that would be probing their access control
rather than asking them about it, so we're asking directly instead.

**Sent to the same EDI integrations contact as draft #1, not generic support** — this is a
technical API-credential request building on the account relationship we already have for Bulk
Data, which is the most accurate way to frame it. Question 1 below leads with the most promising
lead found while re-investigating this (2026-12-22): our own `SanMarConnector.ts` already
documents that SanMar's PromoStandards suite includes a dedicated **Media Content 1.1/1.2 service
(`getMediaContent`)** for authorized image retrieval, separate from the Bulk Data service we
already have working credentials for — it just needs its own EDI-issued password that was never
requested.

**To:** sanmarintegrations@sanmar.com (same confirmed EDI integrations contact as draft #1)
**Subject:** Media Content service access + product image display (403 on embedded SanMar images)

> Hi SanMar Integrations team,
>
> Following up on our Bulk Data integration (customer [account number]) — we have a separate,
> more specific request about product images.
>
> 1. **Your Integration Guide documents a Media Content 1.1/1.2 service (`getMediaContent`) that
>    needs its own EDI-issued password, separate from our existing Bulk Data credentials. Could
>    you issue us that credential?** This looks like the most direct, already-authorized path to
>    real product photography for our site, and we'd like to use it instead of anything
>    CDN-hotlinking-based.
>
> Separately, we're also seeing product image URLs embedded on our website (e.g.
> `media.sanmarcanada.com/...`) return HTTP 403 Forbidden from CloudFront, even though the exact
> same URL loads fine when opened directly. Could you please also confirm:
>
> 2. Whether authorized resellers may display SanMar product images on their own e-commerce
>    websites at all (independent of the Media Content service above).
> 3. We found the Image Library linked from sanmarcanada.com (sign-in at `/imglib`) — does our
>    existing wholesale account already have access to it, and if so, do its terms permit using
>    those images on our own e-commerce product pages (not just marketing collateral)?
> 4. **Whether we may cache and rehost SanMar product images on our own infrastructure/CDN** under
>    our wholesale account, rather than depending on live hotlinking from `media.sanmarcanada.com`
>    going forward — we're happy to credit/attribute SanMar however required, and to limit this to
>    products we actually carry.
> 5. Whether our website domain needs to be allowlisted for image access, if hotlinking is in fact
>    the intended access pattern once authorized.
>
> We would appreciate guidance on the recommended integration method.
>
> Thank you,
> Maple Imprint Website Development Team

---

## 2. S&S Activewear — API access

**SUPERSEDED (2026-12-22) — do not send as written.** We already have real, working, verified
dealer API access (account C05087, confirmed live 2026-08-02 — see
`catalogue-engine/src/integrations/suppliers/ssactivewear/README.md`). Sending this would
confusingly ask S&S to grant something we already have. Kept here for the rate-limit/documentation
sub-questions only, which could still be folded into **2a** below if useful.

**To:** via your S&S account rep, or through the contact options at `ssactivewear.com/marketing/edi`
(a human should open that page directly — our tooling couldn't fetch it automatically to confirm
the exact contact method)
**Subject:** API access request — Maple Imprint (S&S wholesale account)

> Hi [rep name / S&S team],
>
> We're Maple Imprint Ltd. ([account number]), and we'd like to set up API access to sync
> product, pricing, and inventory data into our own systems. We understand there's a REST API at
> `api.ssactivewear.com` as well as a PromoStandards option.
>
> Could you help us with:
>
> 1. Generating an API key for our account (we understand this is done via "My Account")
> 2. Confirming the current rate limit (we've seen 60 requests/minute mentioned — is that still
>    accurate?)
> 3. Any documentation beyond what's publicly listed, especially around image usage/redistribution
>    rights under our wholesale terms (see #4 below)
>
> Thanks!
>
> [Your name]
> Maple Imprint Ltd.
> [phone / email]

---

## 2a. S&S Activewear — consolidated image-access request (ready to send)

Combines #2 and #4 above into one email specifically focused on the image problem (our site's
Shop/homepage currently shows "Image coming soon" for ~78% of the apparel catalogue because
`cdn.ssactivewear.com` returns a 403 for our hotlinked requests) — send this instead of #2/#4
separately if image access is the priority, since it covers the same ground in one message.

**To:** via your S&S account rep, or through the contact options at `ssactivewear.com/marketing/edi`
(a human should open that page directly — our tooling couldn't fetch it automatically to confirm
the exact contact method)
**Subject:** Product image access request — Maple Imprint (S&S wholesale account [account number])

> Hi [rep name / S&S team],
>
> We're Maple Imprint Ltd. ([account number]), an Ottawa-based custom printing and promotional
> products company. We're building our product catalogue on our own website using your product
> data, and we've run into an access issue specifically with product images: requests to
> `cdn.ssactivewear.com` from our site are currently being blocked (HTTP 403), so none of your
> product photos are displaying for our customers.
>
> For reference, here's exactly what we're seeing (confirmed again 2026-11-17):
>
> ```
> GET https://cdn.ssactivewear.com/Images/Color/102738_f_fm.jpg
> → HTTP/1.1 403 Forbidden
> → Server: cloudflare
> → Response body: "error code: 1009"
> ```
>
> This reproduces for every product image URL we've tried (same shape, different file names, e.g.
> `/Images/Color/115024_f_fm.jpg`, `/Images/Color/108084_f_fm.jpg`) — it isn't specific to one
> product or image. For comparison, the equivalent request to one of our other suppliers'
> image CDNs returns a normal `200 OK`, so this looks specific to how `cdn.ssactivewear.com`'s
> Cloudflare configuration is treating our requests (Cloudflare error 1009 is typically an
> IP/ASN-level or bot-management block, not a per-URL permissions issue, for what that's worth on
> your end).
>
> Could you help us with:
>
> 1. **We found `https://promostandards-ca.ssactivewear.com/` documents a PromoStandards Media
>    Content 1.1.0 service (`mediacontent/v1/mediacontentservice.svc`), separate from the REST API
>    at `api-ca.ssactivewear.com` we already use for catalogue/pricing/inventory sync. Could you
>    issue us credentials/access for this service specifically?** We weren't able to reach either
>    the documentation page or the service endpoint without being logged in (both return 403 to an
>    unauthenticated request), so we don't yet know what it requires or returns — just that it
>    looks like the most direct, already-standards-based path to real product photography.
> 2. **An alternative image delivery method**, if hotlinking isn't the intended access pattern —
>    a referrer allowlist for our domain, a signed-URL approach, or whatever your preferred
>    integration method is.
> 3. **Explicit permission to cache and rehost your product images** on our own
>    infrastructure/CDN under our wholesale account, so we're not dependent on live hotlinking at
>    all going forward. We'd of course credit/attribute S&S Activewear however you require, and
>    we're happy to limit this to images for products we actually carry.
> 4. We've also seen that you offer free, downloadable, distributor-brandable digital catalogs —
>    are the product photos in those catalogs licensed for us to extract and display per-item on
>    our own e-commerce product pages (not just as a branded PDF/print piece), or are they intended
>    for marketing collateral only?
> 5. We also tried your Marketing Tools pages (Image Library, Data Library) directly at
>    `en-ca.ssactivewear.com/marketing/` and got HTTP 403 on every one, even just browsing them —
>    is that an account-login wall, or something else blocking the request? What's the correct way
>    for an authorized wholesale account to reach those resources?
> 6. While we're in touch — generating an API key for product/pricing/inventory data sync as well
>    (we understand this is done via "My Account"), if that's a separate step from the above.
>
> Happy to hop on a call if that's easier, or to provide our account number/domain for
> verification. Thanks for your help!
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
- For S&S specifically: send **2a** (the consolidated image-access version) rather than #2 and #4
  separately — it covers the same ground in one message and is the one actually referenced as
  "ready to send" in the launch checklist. #2 and #4 are kept as-is below for reference/reuse with
  other suppliers, not because they still need sending separately for S&S.
- Once you get responses (credentials, API docs, confirmed rate limits, image rights answers),
  paste them back and the actual connector implementation can start — see
  `src/integrations/suppliers/_template/README.md` for exactly what happens next once access
  exists.
- Never paste raw API keys/passwords into a chat thread if you can avoid it — describe what you
  have and where it's stored, and it can be wired into `.env` from there without needing to see
  the raw secret directly in conversation.
