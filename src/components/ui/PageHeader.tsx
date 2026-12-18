import { ViewTransition } from "react";
import { Container } from "@/components/ui/Container";
import { BackButton } from "@/components/ui/BackButton";

export function PageHeader({
  eyebrow,
  title,
  description,
  showBack = true,
  viewTransitionName,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  showBack?: boolean;
  /** Shares this heading's identity with another page's heading (e.g. the homepage Shop Preview)
   *  so the browser's View Transition morphs one into the other on navigation, instead of a hard
   *  cut — see ShopPreview.tsx. Omit on pages with nothing to morph from. */
  viewTransitionName?: string;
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
