import { defineConfig, devices } from "@playwright/test";
import { refuseIfProductionSupabaseUrl } from "./src/lib/server/knownProductionSupabaseProject";

/** Real-browser end-to-end tests against the LOCAL dev server only — never a Vercel Preview/
 *  Production URL. See e2e/README.md for the mocking strategy (every Supabase-backed API route
 *  is intercepted at the browser network layer; nothing here ever writes to live Supabase, makes
 *  a real payment, or sends a real email). Chromium only — Firefox/WebKit binaries were never
 *  installed, to keep the install light; see e2e/README.md for how to add them if ever needed. */

// Defense in depth beyond the browser-level mocks above: `webServer` below launches `next dev`,
// which loads .env.local itself -- if a missed mock ever let a real request through, or
// .env.local is ever pointed at Production again, this refuses to even start the suite rather
// than risk a real write. Checked here (config load time), not inside a test, so it blocks the
// webServer from starting at all.
refuseIfProductionSupabaseUrl(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  "NEXT_PUBLIC_SUPABASE_URL (.env.local, loaded by the `next dev` server Playwright launches)",
);

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  // Explicit, not Playwright's own CPU-count-based default (this machine reports 32 logical
  // cores -- see next.config.ts's `experimental.cpus` comment on the same machine -- which the
  // default heuristic would read as "run many workers," vastly exceeding what this environment can
  // actually sustain). Round 2 (2026-12-24) root-caused a cluster of generic 30s timeouts, mostly
  // on Studio/Konva-canvas-heavy specs, that looked like flaky/contended tests but were not:
  // every single one passed reliably and repeatedly in isolation, then failed again, identically,
  // on a freshly rebuilt server (ruling out build-cache staleness, the other known cause of
  // spurious failures here) -- purely a function of how many Playwright workers ran at once.
  // Empirically verified: workers=4 still produced 3 failures across Studio-heavy specs; workers=2
  // was 100% reliable across repeated runs of the full Studio/keyboard-nav set, with runtime still
  // reasonable (18 tests in ~37s). Raise this only after re-verifying on this same combined set,
  // not just a quick smoke test -- the failures this fixes don't show up until real concurrent
  // load across multiple heavy specs.
  //
  // SUPERSEDED 2026-12-28: this dev machine has since hit repeated full-system OOM crashes
  // (paging file exhaustion, not just test flakiness) running even a single `next dev` instance
  // alongside this suite. See docs/LOW-MEMORY-DEVELOPMENT.md -- workers is capped at 1 as a
  // standing restriction until that document says otherwise, superseding the workers=2 finding
  // above for this machine.
  workers: 1,
  retries: 0,
  reporter: [["list"], ["html", { open: "never" }]],
  timeout: 30_000,
  use: {
    baseURL: "http://localhost:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  // Reuses the dev server if one is already running on :3000 (common in this environment),
  // otherwise starts one itself. Never points at a Preview/Production URL.
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000",
    reuseExistingServer: true,
    timeout: 120_000,
  },
  projects: [
    {
      name: "Desktop Chrome",
      // 1600x900 -- a stable, representative widescreen baseline for this suite's existing
      // screenshots. Header.tsx's real desktop nav now renders from Tailwind's xl breakpoint
      // (1280px, lowered from 2xl/1536px 2026-12-24 -- that threshold hid the entire desktop
      // nav/search/cart/CTA on every common laptop width, a real defect, not a deliberate choice;
      // see browsing.spec.ts), so the default Desktop Chrome viewport (1280px) would now see the
      // real desktop nav too -- this override is kept for test-baseline stability, not because a
      // narrower width would fall back to the mobile menu anymore.
      use: { ...devices["Desktop Chrome"], viewport: { width: 1600, height: 900 } },
    },
    {
      name: "Mobile Chrome",
      use: { ...devices["Pixel 5"] },
    },
  ],
});
