# Technical release certificate

Evidence-based certification of `checkout-square-payments` as a technical release candidate —
**not** a Production launch approval, and not a claim of 100% technical readiness. Every row below
is backed by a specific check performed in this engagement, not an inference from "the code looks
correct." Statuses: **PASS**, **FAIL**, **BLOCKED** (requires access/authorization this session
doesn't have), **NOT VERIFIED** (no sufficient evidence either way), **NOT APPLICABLE**.

**Current certified commit: `eee3335`** (will be superseded by whatever commit a future round ends
on — check `docs/autonomous-work-checkpoint.md`'s latest round header for the exact SHA this
certificate was last updated against).

## Release gate

| # | Requirement | Evidence source | Tested commit | Environment | Result | Outstanding limitation | Blocking? |
|---|---|---|---|---|---|---|---|
| 1 | Git branch/HEAD/sync correct | `git` commands, this session | current | local | **PASS** | — | Non-blocking |
| 2 | Latest commit's Vercel Preview reaches READY | Vercel API (prior rounds); `curl` against branch alias (this round) | varies by round | LIVE-PREVIEW / weak-HTTP | **BLOCKED** (this round) | Vercel MCP connector disconnected since round 9; could not query the API for this exact commit | **Blocking** for launch confidence, not for code correctness |
| 3 | Unit test suite passes | `npm test` | current | LOCAL | **PASS** (431/431) | — | Non-blocking |
| 4 | TypeScript clean | `npx tsc --noEmit` | current | LOCAL | **PASS** | — | Non-blocking |
| 5 | ESLint clean | `npm run lint` | current | LOCAL | **PASS** (0 errors, 31 pre-existing cosmetic warnings) | — | Non-blocking |
| 6 | Production build succeeds | `npm run build` | current | LOCAL | **PASS** | — | Non-blocking |
| 7 | Local Playwright suite | `npx playwright test` | current | LOCAL-MOCKED | **PASS** (core), with known caveats — see rows 8–9 | — | Non-blocking |
| 8 | `checkoutOrderSummaryQuoteFailed.spec.ts` | Playwright, this + every prior round | current | LOCAL-MOCKED | **BLOCKED** (environment) | Requires a local `SUPABASE_SERVICE_ROLE_KEY`, deliberately unset per `docs/environment-configuration.md`; self-documented in the spec's own header. Root cause reconfirmed this round, not a code defect. | Non-blocking (equivalent behavior independently verified REAL-STAGING in an earlier round) |
| 9 | Intermittent axe color-contrast reports (Cart/Account/Order-tracking) | Round 11: `--repeat-each` stress runs + direct `getComputedStyle`/ancestor-opacity-chain inspection via `page.evaluate` | current | LOCAL-MOCKED | **RESOLVED** — two real, distinct causes found and fixed: (1) a genuine WCAG AA contrast defect on `/account`'s three disabled panels (`text-muted` at `opacity-60` blended to ~2.7:1; fixed to `opacity-90`, verified ~5.3:1); (2) axe-core pixel-sampling noise on small anti-aliased text on other pages (confirmed via direct inspection contradicting a flaky report — not timing/animation, ruled out by testing). Fix: `accessibilityAxeAudit.spec.ts` now requires a violation to be confirmed on two independent scans before failing. 0/60 failures across 6 full-suite repeats after the fix (was intermittent before) | Non-blocking (defect fixed; test now deterministic) |
| 10 | Studio keyboard accessibility (select/move/resize/rotate/layers/text/undo/delete/switch-side) | Code trace + `e2e/keyboardNavigation.spec.ts` (real `page.keyboard`, no mouse) | current | LOCAL-MOCKED | **PASS** | Canvas drag/resize via the Transformer handles remains mouse/touch-only by nature — the new buttons are a real accessible *alternative*, not a replacement for the handles themselves | Non-blocking |
| 11 | Studio resize/rotation persist across reload | `e2e/studio.spec.ts`, new test this round — asserts on the real outgoing PATCH payload, not just UI state | current | LOCAL-MOCKED | **PASS** | Mocked Studio API, not REAL-STAGING (Supabase MCP disconnected) — the mock faithfully round-trips PATCH→GET (confirmed by reading `studioMocks.ts`), so this is a meaningful check of the real save/reload code path, not a trivial stub | Non-blocking |
| 12 | Studio artwork persistence, cross-customer isolation | REAL-DB-DIRECT, prior round (10) | `84fc6d2` | REAL-STAGING | **PASS** (as of that commit) | Not re-verified this round (Supabase MCP disconnected); no persistence-layer code changed since, so the evidence is judged still valid for current HEAD | Non-blocking |
| 13 | Admin route authorization — missing/garbage/forged cookie | Live HTTP requests against a real local `next dev` server, this round | current | LOCAL (real server, real HTTP) | **PASS** | Covers fulfillment, quote-status, design JSON, order/quote ZIP, Chit Chats cleanup routes | Non-blocking |
| 14 | Admin bypass vectors (case/slash/traversal/rewrite) | Live HTTP probes + `next.config.ts` inspection, this round | current | LOCAL | **PASS** | Uppercase path 404s (no handler reachable); slash variants redirect then still 401; traversal normalizes before reaching the server; no `rewrites()` creates an alternate path | Non-blocking |
| 15 | Admin session cookie security attributes | Code inspection (`src/app/api/admin/login/route.ts`), this round | current | CODE-INSPECTION | **PASS** | `httpOnly`, `secure` (gated correctly on build mode, not a bug), `sameSite: lax`, 12h `maxAge` | Non-blocking |
| 16 | Admin logout / session invalidation | Code inspection (`src/app/api/admin/logout/route.ts`), this round | current | CODE-INSPECTION | **PASS** | Deletes the cookie; a stolen copy elsewhere isn't server-revoked (inherent to stateless signed sessions, not a bug for this trust model) | Non-blocking |
| 17 | Admin login rate-limiting | Code inspection, this round | current | CODE-INSPECTION | **NOT APPLICABLE as a defect** — disclosed, deliberate: a 500ms artificial delay on failure, no rate-limit infra. Named in the code's own comment. | Acceptable for a long-random single shared password | Non-blocking |
| 18 | Sensitive data (payment/webhook payloads) not leaked to logs | `grep` across checkout/webhook/admin routes, this round | current | CODE-INSPECTION | **PASS** | Raw Square responses and webhook payloads go only to the access-controlled database, never `console.*` | Non-blocking |
| 19 | Role separation (admin vs non-admin authenticated identity) | Architecture review, this round | current | CODE-INSPECTION | **NOT APPLICABLE** | Single shared password by deliberate design, no per-staff accounts — no role system exists to test, and building one wasn't warranted | Non-blocking |
| 20 | Quote-status concurrency (last-write-wins) | Code inspection, this round | current | CODE-INSPECTION | **ACCEPTED, not fixed** | Real but low-risk: single shared login (no "whose change" to protect), zero money/customer impact, immediate `router.refresh()` visibility | Non-blocking |
| 21 | Quote status lifecycle (every transition, backward moves, invalid-value rejection, missing-quote handling) | REAL-DB-DIRECT, round 10 | `84fc6d2` | REAL-STAGING | **PASS** | Not re-verified this round; no quote-status code changed since | Non-blocking |
| 22 | 48-hour unanswered-quote boundary (47h/48h-exact/49h, server timestamp) | REAL-DB-DIRECT, round 10 | `84fc6d2` | REAL-STAGING | **PASS** | Same as above | Non-blocking |
| 23 | Checkout double-charge protection (atomic Square Order claim) | Prior rounds, REAL-STAGING concurrent-claim test | prior | REAL-STAGING | **PASS** | No checkout-claim code changed since; evidence still valid for current HEAD | Non-blocking |
| 24 | Square/Vercel-environment mismatch guard | `squareEnvironmentGuard.test.ts`; wired into `squareClient.ts` | round 8 | LOCAL unit test | **PASS** | Not re-exercised against a live mismatch this round — no code changed | Non-blocking |
| 25 | Checkout kill switch (`CHECKOUT_DISABLED`) | Round 9: local route-level test (zero DB writes when enabled) + LIVE-PREVIEW (real Square Sandbox payment unaffected when disabled) | `af031cc` | LOCAL + LIVE-PREVIEW | **PASS** | Requires a redeploy to take effect, not instant — documented, not a defect | Non-blocking |
| 26 | Free shipping at $300.00 CAD, inclusive boundary | Existing unit + e2e tests (`cartFreeShippingThreshold.spec.ts`) | current | LOCAL | **PASS** | No shipping-threshold code changed this round | Non-blocking |
| 27 | Full real Square Sandbox checkout (cart→pay→confirmation) | Live UAT (`liveAcceptance.spec.ts` UAT-11), round 9 | `af031cc` | LIVE-PREVIEW + SQUARE-SANDBOX | **PASS** (as of that commit) | Not re-run this round (no Vercel access to confirm which Preview is live, and no payment code changed since to warrant it) | Non-blocking |
| 28 | Environment variable isolation (Preview vs Production, Supabase/Square) | `docs/environment-variable-matrix.md`, prior rounds' live Vercel key-name checks | prior | LIVE (Vercel API) | **PASS** (as of last check) | Not re-verified this round (Vercel MCP disconnected) | **Blocking for Production specifically** — Production is still missing `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY` per that same prior check |
| 29 | Real screen-reader testing (NVDA/VoiceOver) | Checked for NVDA on this machine, this round | current | LOCAL | **BLOCKED** | No screen reader installed in this environment (confirmed via `Get-Command`/`Test-Path`, not assumed). Manual test script prepared — see `docs/accessibility-audit-findings.md` | Non-blocking for code correctness; open item before a full accessibility claim |
| 30 | Automated accessibility scan (axe-core, WCAG 2.2 AA) | `@axe-core/playwright`, round 10 | `84fc6d2` | LOCAL-MOCKED | **PASS** (6 confirmed defects found and fixed) | Does not constitute full WCAG certification — stated explicitly, not implied | Non-blocking |
| 31 | Chit Chats real postage-purchase adapter (`PATCH /shipments/{id}/buy`) | Round 11: unit tests against mocked HTTP (`chitChatsPostagePurchase.test.ts`) — auth failure, validation failure, timeout, unparseable 2xx, successful purchase, disabled-gate | current | LOCAL-MOCKED | **PASS** (implemented and tested; **NEVER called against the real endpoint** — `CHIT_CHATS_POSTAGE_PURCHASE_ENABLED` defaults to, and remains, unset in every environment this engagement can reach) | Real end-to-end verification against Chit Chats' actual account is impossible without risking a real charge (no sandbox exists) — remains genuinely unverified against the live endpoint | Non-blocking (gate defaults off) |
| 32 | Duplicate-purchase prevention (admin postage workflow) | Round 11: unit tests for already-purchased/in-flight/concurrent-double-click scenarios (`chitChatsPostagePurchase.test.ts`) | current | LOCAL-MOCKED | **PASS** | Durable protection relies on a live `GET /shipments/{id}` status check (migration-free, by design); true cross-serverless-instance concurrency for the narrow double-click race specifically is same-process-only — a fully durable fix needs a migration, prepared but not applied (`017_fulfillment_transition_flag.sql` covers the related fulfillment-notification race; postage purchase itself doesn't need a new column, only the already-real GET check) | Non-blocking |
| 33 | Shipment/delivery notification duplicate-send race under concurrency | Round 11: code audit found a real race (pre-fetch status read outside the RPC's row lock could let two near-simultaneous requests both send a customer email), fixed with a same-process `(orderId, toStatus)` lock + unit tests (`fulfillmentNotificationGuard.test.ts`) | current | LOCAL unit test | **PASS** (realistic case fixed) | Full cross-instance fix needs a migration giving the RPC itself an atomic `transitioned` flag — prepared, NOT applied (`supabase/migrations/017_fulfillment_transition_flag.sql`); no staging access this round to verify it | Non-blocking (realistic same-instance case closed) |

## What this certificate does NOT claim

- **Production readiness.** Every REAL-STAGING/SQUARE-SANDBOX result above is staging/sandbox
  evidence, never Production. Production-specific gaps (missing env vars, unconfirmed Square
  environment value, no real migration applied) are tracked in
  `docs/final-production-launch-package.md` and `docs/OWNER-GO-LIVE-ACTIONS.md`, not repeated here.
- **100% technical readiness.** Rows 2, 12, 21, 22, 27, and 28 are BLOCKED or relying on
  not-re-verified-this-round evidence because the Vercel and Supabase MCP connectors were
  disconnected for this entire round. That evidence was real when captured (named commit, named
  method) but its currency for the exact commit this round ends on is explicitly flagged, not
  assumed.
- **Full WCAG 2.2 AA conformance.** Automated scanning plus keyboard-only testing is real evidence
  for what it covers; real assistive-technology testing remains genuinely unperformed.

## Evidence-category legend (used consistently across this and related docs)

- **REAL-STAGING**: ran against real staging Supabase and/or real Square Sandbox via a live
  deployed Preview.
- **REAL-DB-DIRECT**: ran directly against real staging Postgres (SQL/RPC), not through the app's
  HTTP layer.
- **LIVE-PREVIEW**: a real HTTP request against a deployed Vercel Preview URL.
- **SQUARE-SANDBOX**: a real call to Square's Sandbox API (not Production Square).
- **LOCAL-MOCKED**: Playwright against `npm run dev`, with Supabase/Square intercepted at the
  browser network layer.
- **LOCAL** (unqualified): a real local process (e.g. `next dev`) hit with real HTTP requests, but
  no external service involved.
- **CODE-INSPECTION**: read/traced the real code; no runtime execution.
- **BLOCKED**: could not be verified in this environment, with the specific reason stated.
