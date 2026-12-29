"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Section } from "@/components/ui/Section";
import { Container } from "@/components/ui/Container";

// searchCatalogue() runs entirely in-memory against SHOP_PRODUCTS, so a genuine crash here would
// mean a real bug, not a flaky external dependency -- still, a search box breaking must never
// strand a customer with a blank/unstyled page when a clear recovery path (retry, or go browse
// the catalogue directly) is one click away.
export default function SearchError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[search] page error:", error);
  }, [error]);

  return (
    <Section tone="canvas">
      <Container className="flex flex-col items-center px-0 py-16 text-center">
        <div role="alert" className="flex flex-col items-center">
          <p className="font-display text-lg font-semibold text-ink-900">Search isn&apos;t working right now</p>
          <p className="mt-2 max-w-md text-sm text-muted">
            Something went wrong loading these results. You can try again, or browse the catalogue directly.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={reset}
              className="rounded-full bg-ink-950 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-maple-gradient hover:text-ink-950"
            >
              Try again
            </button>
            <Link
              href="/shop"
              className="rounded-full border border-sand bg-white px-5 py-2.5 text-sm font-semibold text-ink-900 hover:border-ink-950/25"
            >
              Browse all products
            </Link>
          </div>
        </div>
      </Container>
    </Section>
  );
}
