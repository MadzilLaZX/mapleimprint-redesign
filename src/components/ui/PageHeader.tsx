import { ViewTransition } from "react";
import { Container } from "@/components/ui/Container";
import { BackButton } from "@/components/ui/BackButton";
import { Breadcrumbs, type BreadcrumbItem } from "@/components/ui/Breadcrumbs";

export function PageHeader({
  eyebrow,
  title,
  description,
  showBack = true,
  viewTransitionName,
  breadcrumbs,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  showBack?: boolean;
  /** Shares this heading's identity with another page's heading (e.g. the homepage Shop Preview)
   *  so the browser's View Transition morphs one into the other on navigation, instead of a hard
   *  cut — see ShopPreview.tsx. Omit on pages with nothing to morph from. */
  viewTransitionName?: string;
  /** Real, visible breadcrumb trail -- only meaningful on pages with genuine multi-level
   *  hierarchy (e.g. product detail: Products > Category > Subcategory). Pairs with
   *  buildBreadcrumbJsonLd() for matching structured data; omit on flat top-level pages. */
  breadcrumbs?: BreadcrumbItem[];
}) {
  const heading = (
    <h1 className={`max-w-2xl font-display text-4xl font-medium tracking-tight md:text-5xl ${eyebrow ? "mt-3" : ""}`}>
      {title}
    </h1>
  );

  return (
    <section className="bg-ink-950 pt-16 pb-14 text-white lg:pt-20 lg:pb-16">
      <Container>
        {showBack && <BackButton />}
        {breadcrumbs && <Breadcrumbs items={breadcrumbs} />}
        {eyebrow && (
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-orange">{eyebrow}</p>
        )}
        {viewTransitionName ? <ViewTransition name={viewTransitionName}>{heading}</ViewTransition> : heading}
        {description && (
          <p className="mt-5 max-w-xl text-base leading-relaxed text-white/65">{description}</p>
        )}
      </Container>
    </section>
  );
}
