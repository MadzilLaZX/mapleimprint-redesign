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
