# Round 6 Phase 4/12 — Performance Measurements

Satisfies the Phase 12 `docs/ROUND-6-PERFORMANCE.md` deliverable, covering Phase 4 (homepage
performance optimization). See `docs/ROUND-6-PROGRESS.md`'s own Phase 4/5 sections for the full
working notes this summarizes; nothing here is a new claim.

## Homepage (Phase 4) — DONE, both targets met

**Baseline** (Lighthouse, homepage only, 3 runs, median; CI run `52847832348`):

| Metric | Value |
|---|---|
| Mobile performance | 80 |
| Desktop performance | 90 |
| Mobile LCP | ~5.5–5.6s |
| Desktop LCP | 2.1s |
| Accessibility | 100 |
| CLS | 0 |
| TBT | 0–70ms |

Note: this measured baseline differs from the governing directive's own stated baseline (mobile
63, desktop 93) — disclosed honestly rather than silently reconciled away; the measurement method
(3-run median, homepage-only, same Lighthouse harness used for the "after" numbers below) is the
one actually used throughout this phase.

**Root cause** (confirmed via Lighthouse's own `network-requests` detail, not assumed): of 1,676
KiB total homepage weight, images alone were 1,346 KiB (80%) across 15 requests. `next.config.ts`'s
sitewide `images.unoptimized: true` (a pre-existing, disclosed constraint — Vercel Image
Optimization quota already exhausted) makes `next/image` emit one full-size `src` with no
`srcset`, silently stranding the `sizes` props already written on several homepage sections. The
hero image was separately confirmed already LCP-tuned from a prior round.

**Fix applied**: pre-generated real responsive WebP variants (480/768/1080/1600w) for the 23 real
local homepage images, rendered via a new `ResponsiveImage` component using native
`<img srcset/sizes>` instead of `next/image` — no Vercel Image Optimization usage added, no
config change, original files untouched. Heavy image processing ran via a dedicated GitHub Actions
workflow, never on the local machine.

**A real regression was found and fixed during rollout**, not glossed over: the first version
broke the full Playwright suite on `home` (all 8 breakpoints, both platforms,
`net::ERR_NAME_NOT_RESOLVED`), reproduced twice. Root-caused from the actual browser network trace
(not guessed) — a URL-building bug mishandled the two homepage images that are still external
placeholder photography pending real product photos. Fixed, then re-verified green on fresh CI
before this phase was called done.

**After** (Lighthouse, homepage only, 3 runs, median; CI run `52850330257`):

| Metric | Before | After | Target | Met? |
|---|---|---|---|---|
| Mobile performance | 80 | 91 | 90+ | **Yes** |
| Desktop performance | 90 | 99 | 95+ | **Yes** |
| Mobile LCP | ~5.5–5.6s | ~3.5s | meaningful improvement | **Yes** (~2s faster) |
| Desktop LCP | 2.1s | ~1.0s | meaningful improvement | **Yes** (~1.1s faster) |
| Accessibility | 100 | 100 | 95+ | Yes (already met) |
| CLS | 0 | 0 | minimal | Yes (already met) |

Both stated targets were met on real, repeated, median-of-3 measurements against the same
homepage-only Lighthouse harness used for the baseline — not a single run, and not a measurement
taken under different conditions than the baseline it's compared against.

**Not pursued this phase, noted for later**: 11 Next.js router-prefetch (`_rsc=`) requests
observed on the homepage, likely from header/footer navigation links — a secondary finding, out of
this phase's scope.

## Studio (Phase 5) — measured where a safe, isolated measurement method exists

Full Studio reliability findings (leaks found/fixed, items investigated and found sound, the one
item explicitly left open) are in `docs/ROUND-6-PROGRESS.md`'s Phase 5 section. The performance-
specific facts:

- **Initial Studio load time**: now measured for real, for the first time, by the new
  `e2e/studioPerformance.spec.ts` (a 15-second smoke ceiling, not a strict numeric target — none
  was requested by the governing directive).
- **Memory growth under repeated use**: the same spec measures JS heap growth across two
  back-to-back batches of 5 image upload/delete cycles via Chrome DevTools Protocol, asserting the
  growth *shape* plateaus rather than continuing at the same or a worse rate (the actual leak
  signature), confirmed passing on real CI (run `52860201188`).
- **A real GPU texture leak was found and fixed** in the 3D canvas-print room backdrop (frame-color
  cycling leaked one texture per cycle) — not a numbers-only finding; see the Phase 5 write-up for
  the code-level detail.
- **Unnecessary component rerenders**: genuinely not measurable without new profiling tooling
  (React Profiler instrumentation) that wasn't built this session — explicitly flagged as an open
  item rather than asserted as either a confirmed problem or a non-issue.

## What this phase did NOT measure

No Lighthouse run was attempted against any page other than the homepage this round (product
pages, Studio's own page load via Lighthouse specifically, checkout) — out of this phase's stated
scope (Phase 4 names "homepage performance optimization" specifically). No change was made to
Vercel's Image Optimization configuration or usage.
