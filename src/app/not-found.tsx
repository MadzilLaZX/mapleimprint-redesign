import Link from "next/link";
import { ArrowRight, House } from "@phosphor-icons/react/dist/ssr";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { Container } from "@/components/ui/Container";

// Next.js's App Router renders this for any unmatched route, completely outside every route
// group's own layout (a 404 never "enters" (site)/layout.tsx's segment tree, even for a mistyped
// /products/... URL) -- so this composes Header/Footer directly rather than relying on that
// layout, the only way a true catch-all 404 gets the site's real chrome instead of Next.js's own
// unstyled default. Found via real-browser testing 2026-12-24: no not-found.tsx existed anywhere
// in the app, so every 404 showed a blank, unbranded "This page could not be found" with no way
// back to the site except the browser's own back button.
export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col">
      <Header />
      <main id="main-content" className="flex flex-1 items-center justify-center bg-canvas px-6 py-24">
        <Container className="flex flex-col items-center text-center">
          <p className="font-display text-sm font-semibold uppercase tracking-[0.14em] text-muted">404</p>
          <h1 className="mt-3 font-display text-3xl font-semibold text-ink-900 md:text-4xl">
            We couldn&apos;t find that page.
          </h1>
          <p className="mt-3 max-w-md text-sm text-muted">
            The link may be outdated, or the page may have moved. Here&apos;s how to get back on track.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/"
              className="group/cta inline-flex items-center justify-center gap-2 rounded-full bg-ink-950 px-5 py-3 text-sm font-semibold text-white transition-colors duration-200 ease-[var(--ease-premium)] hover:bg-maple-gradient hover:text-ink-950"
            >
              <House className="size-4" weight="bold" />
              Back to homepage
            </Link>
            <Link
              href="/products"
              className="inline-flex items-center justify-center gap-2 rounded-full border border-sand bg-white px-5 py-3 text-sm font-semibold text-ink-900 transition-colors hover:border-ink-950/25"
            >
              Browse products
              <ArrowRight className="size-3.5" weight="bold" />
            </Link>
          </div>
        </Container>
      </main>
      <Footer />
    </div>
  );
}
