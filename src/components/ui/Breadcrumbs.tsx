import Link from "next/link";
import { CaretRight } from "@phosphor-icons/react/dist/ssr";

export type BreadcrumbItem = { name: string; href?: string };

/** Real, visible breadcrumb trail -- not just structured data with nothing on the page to back it
 *  up (Google's own guidance: BreadcrumbList markup must mirror visible content). The final item
 *  has no href (it's the current page, matching aria-current="page" convention) and no trailing
 *  separator. Pair with buildBreadcrumbJsonLd() for the matching schema.org markup, built from
 *  this exact same list so the two can never drift apart. */
export function Breadcrumbs({ items }: { items: BreadcrumbItem[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-4">
      <ol className="flex flex-wrap items-center gap-1.5 text-xs text-white/55">
        {items.map((item, i) => {
          const isLast = i === items.length - 1;
          return (
            <li key={item.name} className="flex items-center gap-1.5">
              {item.href && !isLast ? (
                <Link href={item.href} className="transition-colors hover:text-white">
                  {item.name}
                </Link>
              ) : (
                <span aria-current={isLast ? "page" : undefined} className={isLast ? "text-white/80" : undefined}>
                  {item.name}
                </span>
              )}
              {!isLast && <CaretRight className="size-2.5" weight="bold" />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function buildBreadcrumbJsonLd(items: BreadcrumbItem[], siteUrl: string) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      ...(item.href ? { item: `${siteUrl}${item.href}` } : {}),
    })),
  };
}
