import type { ComponentType } from "react";
import Image from "next/image";
import Link from "next/link";
import { EnvelopeSimple, InstagramLogo, MapPin, Phone } from "@phosphor-icons/react/dist/ssr";
import { Container } from "@/components/ui/Container";
import { BUSINESS, BUSINESS_ADDRESS_ONE_LINE, PRODUCT_CATEGORIES, SOCIAL_LINKS, SOLUTIONS } from "@/lib/constants";

const SOCIAL_ICONS: Record<string, ComponentType<{ className?: string }>> = { instagram: InstagramLogo };
// Only entries with a real, owner-confirmed URL render at all -- see SOCIAL_LINKS's own comment.
const activeSocialLinks = SOCIAL_LINKS.filter((s): s is typeof s & { url: string } => s.url !== null);

const helpLinks = [
  { label: "How It Works", href: "/how-it-works" },
  { label: "Print Methods", href: "/print-methods" },
  { label: "Artwork Guidelines", href: "/resources/artwork-guidelines" },
  { label: "FAQ", href: "/resources#faq" },
  { label: "Order Tracking", href: "/account/orders" },
];

const legalLinks = [
  { label: "Privacy Policy", href: "/policies/privacy" },
  { label: "Terms of Service", href: "/policies/terms" },
  { label: "Shipping Policy", href: "/policies/shipping" },
  { label: "Returns & Defects", href: "/policies/returns" },
  { label: "Custom Order Terms", href: "/policies/custom-order-terms" },
  { label: "Accessibility Statement", href: "/policies/accessibility" },
];

export function Footer() {
  return (
    <footer className="border-t border-white/10 bg-ink-950 text-white/70">
      <Container className="grid grid-cols-2 gap-x-8 gap-y-12 py-16 md:grid-cols-6 lg:py-20">
        <div className="col-span-2 md:col-span-2">
          {/* WebP re-encode of the same source art (public/logo/logo-lockup.png, kept in the repo
              as the original) -- 570KB -> 66KB at quality 92, same precedent as the header/hero
              logo assets. Rendered on every single page via this shared Footer, so this is a
              real, site-wide page-weight win, not a one-page optimization. */}
          <Image
            src="/logo/logo-lockup.webp"
            alt="Maple Imprint Ltd."
            width={1529}
            height={432}
            className="h-8 w-auto"
          />
          <p className="mt-5 max-w-xs text-sm leading-relaxed text-white/60">
            Custom apparel, workwear, business printing and promotional products, made and finished in Ottawa.
          </p>
          <ul className="mt-6 space-y-3 text-sm">
            <li className="flex items-start gap-2.5">
              <MapPin className="mt-0.5 size-4 shrink-0 text-orange" />
              <span>
                {BUSINESS.addressLine1}, {BUSINESS_ADDRESS_ONE_LINE}
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <Phone className="mt-0.5 size-4 shrink-0 text-orange" />
              <a href={BUSINESS.phoneHref} className="hover:text-white">
                {BUSINESS.phoneDisplay}
              </a>
            </li>
            <li className="flex items-start gap-2.5">
              <EnvelopeSimple className="mt-0.5 size-4 shrink-0 text-orange" />
              <a href={`mailto:${BUSINESS.email}`} className="hover:text-white">
                {BUSINESS.email}
              </a>
            </li>
          </ul>
        </div>

        <nav aria-label="Products">
          {/* /60, not the previous /40 (~3.7:1 against ink-950, fails WCAG AA's 4.5:1) -- same fix
              applied to the other three column headings and the copyright line below. */}
          <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-white/60">Products</h3>
          <ul className="mt-4 space-y-3 text-sm">
            {PRODUCT_CATEGORIES.slice(0, 6).map((cat) => (
              <li key={cat.slug}>
                <Link href={`/products/${cat.slug}`} className="hover:text-white">
                  {cat.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Solutions">
          <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-white/60">Solutions</h3>
          <ul className="mt-4 space-y-3 text-sm">
            {SOLUTIONS.map((s) => (
              <li key={s.slug}>
                <Link href={`/solutions/${s.slug}`} className="hover:text-white">
                  {s.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Help">
          <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-white/60">Help</h3>
          <ul className="mt-4 space-y-3 text-sm">
            {helpLinks.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="hover:text-white">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Company">
          <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-white/60">Company</h3>
          <ul className="mt-4 space-y-3 text-sm">
            <li>
              <Link href="/about" className="hover:text-white">
                About
              </Link>
            </li>
            <li>
              <Link href="/our-work" className="hover:text-white">
                Our Work
              </Link>
            </li>
            <li>
              <Link href="/contact" className="hover:text-white">
                Contact
              </Link>
            </li>
            {activeSocialLinks.map((social) => {
              const SocialIcon = SOCIAL_ICONS[social.id];
              return (
                <li key={social.id}>
                  <a href={social.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 hover:text-white">
                    {SocialIcon && <SocialIcon className="size-4" />} {social.label}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
      </Container>

      <div className="border-t border-white/10">
        <Container className="flex flex-col gap-4 py-6 text-xs text-white/55 md:flex-row md:items-center md:justify-between">
          <p>&copy; {new Date().getFullYear()} Maple Imprint Ltd. All rights reserved.</p>
          <ul className="flex flex-wrap gap-x-5 gap-y-2">
            {legalLinks.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="hover:text-white/80">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </Container>
      </div>
    </footer>
  );
}
