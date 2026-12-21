# Defensive security review — Phase 3
**2026-12-22, production recovery continuation**

Read-only review across artwork privacy, Storage permissions, signed URL expiration, customer/order/quote isolation, credential handling, upload validation, rate limiting, and staff access — followed by targeted, tested application-level fixes for what's safely fixable without new infrastructure or Production access.

## Findings and what was done about each

### 1. Rate limiting is currently providing zero real protection in Production — not a code defect, a missing migration
`checkRateLimit()` (`src/lib/server/rateLimit.ts`) fails open by design when `check_rate_limit()`/`RateLimitBucket` don't exist — and migration 024 (which creates them) is still outstanding (see `docs/migration-execution-plan.md`). This means every route that calls it today, **including admin login**, has no real throttling in Production right now — only the flat 500ms per-attempt delay on a wrong password. This is correctly coded (fail-open is the right default so a Supabase hiccup can never lock the owner out of their own admin panel), but it means **applying migration 024 is a real security fix, not just a feature activation** — worth weighting into the migration-batch decision, not treated as routine.

### 2. Quote-status and order-confirmation pages had zero rate limiting at all — fixed
Unlike every API route handling similarly sensitive data, `src/app/(site)/quote/[reference]/status/page.tsx` and `src/app/(site)/order/[reference]/confirmation/page.tsx` relied on reference-token entropy alone (quote references are ~30 bits — 6 base32 characters) with no throttling whatsoever on a sustained scripted guesser. **Fixed**: both pages now call `checkRateLimit` the same way the API routes do, keyed per-IP (`quote-status:`/`order-confirmation:`), using a new `RATE_LIMITS.REFERENCE_LOOKUP` tier (20 requests/10 min). Required widening `getClientIp()`'s parameter type so it accepts either a route's real `Request` or a Server Component's `await headers()` result — no behavior change for any existing caller (verified: all pass a real `Request`, which still satisfies the new type). Like every other use of this mechanism, this activates fully only once migration 024 is applied — but it's wired in now so no second deploy is needed the moment it is.

Also added the same tier to `/api/track` (order number + email lookup), which had no rate limiting despite being a POST API route — the two-factor requirement (reference AND email) already makes this harder to abuse than reference-guessing alone, but it had strictly less protection than its sibling routes for no stated reason.

### 3. Uploaded SVGs were stored with an attacker-controlled Content-Type — fixed
`src/lib/uploads/saveUpload.ts` validates real file content via magic-byte sniffing (`detectFileType`/`matchesDeclaredType`) — a renamed file can't masquerade as a different type. But the Storage object's actual `Content-Type` header was set directly from the browser-supplied `file.type` (`contentType: opts.file.type || undefined`), never cross-checked against the verified type. SVG is allowed for the `production-file` category (quote-wizard attachments) and is plain executable XML — a browser treats it as a live document (including embedded `<script>`) when navigated to directly, which is exactly how both the admin "Asset files" list and the customer quote-status page link to it (`<a href={url} target="_blank">`). Impact was contained (the signed URL's origin is `*.supabase.co`, not `mapleimprint.ca`, so this app's own cookies aren't reachable), but it's a real stored-XSS/phishing vector. **Fixed**: Content-Type is now derived from the verified `detected` type via a fixed map, never from client input — SVG specifically stores as `application/octet-stream`, so a direct navigation downloads rather than executes it. No existing caller is affected (every current reader of these URLs already treats them as plain download links, never `<img src>`, for this file type).

### 4. Everything else reviewed: already correct, no change needed
- **Signed URL expiration**: every real call site uses the 600-second default; no production code path requests a longer TTL.
- **Customer/order/quote isolation**: `ownerSession` is enforced via RLS at the database layer (not just checked in application code), keyed off a per-session header the service-role-bypassing admin client never substitutes for. Admin routes are gated centrally by middleware (`src/proxy.ts`) before any route code runs, fail-closed on any exception.
- **Credential handling**: no secret value is ever logged, echoed, or returned to a client anywhere in `src/`. A small number of routes return `err.message` directly, but only for specifically-typed, already customer/staff-safe error classes.
- **Admin login**: password comparison uses `crypto.timingSafeEqual` over fixed-length hashes (not `===`), sessions are HMAC-signed and `httpOnly` with a 12-hour expiry, and rate-limiting is checked before the password comparison runs.
- **Storage bucket/RLS**: the `design-uploads` bucket's earlier public exposure (both the bucket flag and an overly-permissive RLS policy) was already found and fixed in the prior recovery session (2026-12-20) — confirmed still correct, not re-opened by anything this round touched.

## Verification

Full regression suite (765 tests) and a full `tsc --noEmit` typecheck both pass clean after these changes — no existing behavior regressed, including every existing rate-limit, upload, and page-level test.

## Not fixed this round, and why

- **H1's real fix is migration 024**, not application code — tracked in the migration execution plan, not duplicated here.
- A design-level trust note (not a bug): Studio's session identity is a bare, unsigned, non-`httpOnly` UUID cookie — a reasonable, documented trade-off for an anonymous pre-checkout flow, but worth knowing: if that value ever leaks via some other means, the leaker gets that session's Studio data via a direct Supabase REST call. No path to leak it was found this round.
- Tightening the few `err.message`-passthrough error paths (admin-only routes, low severity) was noted but not changed this round — flagged for a future pass, not urgent enough to risk touching an otherwise-working error-handling path without a specific test for it first.
