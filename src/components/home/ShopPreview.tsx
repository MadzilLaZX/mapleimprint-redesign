"use client";

import { useEffect, useRef, useState } from "react";
import { ViewTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { useHydrationSafeReducedMotion } from "@/lib/useHydrationSafeReducedMotion";
import { ArrowRight, CaretLeft, CaretRight } from "@phosphor-icons/react/dist/ssr";
import { Container } from "@/components/ui/Container";
import { Button } from "@/components/ui/Button";
import { Reveal, RevealGroup, RevealItem } from "@/components/ui/Reveal";
import { ProductImage } from "@/components/ui/ProductImage";
import { formatUnitPrice } from "@/lib/pricing/formatUnitPrice";
import type { ShopProduct } from "@/lib/shopProducts";
import type { HomepageCollectionCard, HomepageFeaturedItem } from "@/lib/homepageFeatured";

const CARD_WIDTH = "w-[82%] shrink-0 snap-start sm:w-[46%] lg:w-[29%] xl:w-[23%]";

/** Homepage "Shop Preview" — the bridge between the Hero and the rest of the homepage. Reuses the
 *  site's own horizontal-rail pattern (PopularCategories) rather than a carousel dependency, adds
 *  mouse click-drag and keyboard arrow support on top of the native touch/trackpad/wheel scrolling
 *  that pattern already gets for free, and shares each card's photo identity with its product
 *  detail page (and the /shop grid, opportunistically) via React's <ViewTransition> so clicking a
 *  product morphs its photo into place instead of cutting to a new page. See ProductGallery.tsx
 *  and ProductCard.tsx for the other half of each match, and next.config.ts for the feature flag.
 *  Background is a static dark-to-canvas gradient, not scroll-linked — a seamless blend into
 *  TrustStrip's white below it that can't jank or flash if a scroll listener misfires.
 *
 *  Each rail item is either a real product tile or a collection tile (see homepageFeatured.ts) --
 *  the curated, apparel-first order those items arrive in is never reshuffled here by image
 *  reliability; that tradeoff was a deliberate owner decision (Phase 4, 2026-12-22), not an
 *  oversight. */
export function ShopPreview({ items }: { items: HomepageFeaturedItem[] }) {
  const router = useRouter();
  const reduce = useHydrationSafeReducedMotion();
  const railRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  // Mouse drag-to-scroll state — touch, trackpad and wheel already scroll the rail natively via
  // overflow-x-auto; a desktop mouse click-drag is the one input this pattern doesn't get for free.
  const drag = useRef({ startX: 0, startScroll: 0, active: false, moved: false });

  useEffect(() => {
    const el = railRef.current;
    if (!el) return;

    function update() {
      if (!el) return;
      // The rail's own leading padding (plus scroll-snap) means its resting scrollLeft at the
      // true start isn't 0 — it's the padding value. Compare against that, not a hardcoded 0,
      // or the left edge fade wrongly shows (and obscures the first card) from the very start.
      const restingScrollLeft = parseFloat(getComputedStyle(el).paddingLeft) || 0;
      setCanScrollLeft(el.scrollLeft > restingScrollLeft + 8);
      setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
    }

    update();
    el.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      el.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  if (items.length === 0) return null;

  // Edge fades reveal the real section background through transparency (a CSS mask) rather than
  // painting a solid-color bar on top of it — a painted overlay can't match the background's own
  // gradient at every point beneath it, and stretching one the full height of the rail (which now
  // includes the padding that gives card shadows room to dissipate) turned into a visible block.
  // Masking the rail itself keeps the fade confined to what's actually drawn there, with nothing
  // shown on a side that has no more content to reveal.
  const railMask =
    canScrollLeft || canScrollRight
      ? `linear-gradient(to right, ${canScrollLeft ? "transparent 0" : "black 0"}, black var(--edge-fade), black calc(100% - var(--edge-fade)), ${canScrollRight ? "transparent 100%" : "black 100%"})`
      : undefined;

  function scrollByAmount(direction: 1 | -1) {
    const el = railRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * el.clientWidth * 0.85, behavior: "smooth" });
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      scrollByAmount(1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      scrollByAmount(-1);
    }
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== "mouse") return; // touch/pen already pan the scroller natively
    const el = railRef.current;
    if (!el) return;
    drag.current = { startX: e.clientX, startScroll: el.scrollLeft, active: true, moved: false };
    // Pointer capture is NOT taken here — capturing on every mousedown (including a plain click)
    // can suppress the resulting click event in some browsers, silently swallowing card clicks.
    // It's only taken once real drag movement is confirmed, below.
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!drag.current.active) return;
    const el = railRef.current;
    if (!el) return;
    const dx = e.clientX - drag.current.startX;
    if (Math.abs(dx) > 3 && !drag.current.moved) {
      drag.current.moved = true;
      el.setPointerCapture(e.pointerId);
    }
    if (drag.current.moved) el.scrollLeft = drag.current.startScroll - dx;
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    drag.current.active = false;
    const el = railRef.current;
    if (el && el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
  }

  // Suppresses the click a mouse-drag would otherwise leave behind on whichever card the pointer
  // happened to land on — a drag to scroll shouldn't also navigate.
  function onClickCapture(e: React.MouseEvent) {
    if (drag.current.moved) {
      e.preventDefault();
      e.stopPropagation();
      drag.current.moved = false;
    }
  }

  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-ink-950 from-0% via-ink-900 via-80% to-white py-20 md:py-28 lg:py-32">
      <div
        aria-hidden
        className="pointer-events-none absolute -left-32 top-0 h-[480px] w-[480px] rounded-full bg-maple-gradient opacity-[0.12] blur-[140px]"
      />

      <Container className="relative max-w-none px-0">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 px-6 md:flex-row md:items-end lg:px-8">
          <Reveal className="max-w-xl">
            <ViewTransition name="shop-preview-heading">
              <h2 className="font-display text-3xl font-semibold tracking-tight text-white md:text-4xl">
                Discover what you can create.
              </h2>
            </ViewTransition>
            <p className="mt-4 text-base leading-relaxed text-white/65">
              Apparel, drinkware, signage and personalized gifts — real products from our catalogue,
              ready to customize.
            </p>
          </Reveal>
          <Reveal delay={0.1} className="shrink-0">
            <Button href="/shop" variant="ghost" tone="dark" showArrow>
              Explore the Shop
            </Button>
          </Reveal>
        </div>

        <div className="relative mt-10">
          <RevealGroup stagger={0.045}>
            <div
              ref={railRef}
              role="region"
              aria-label="Featured products — scroll or use arrow keys to browse"
              tabIndex={0}
              onKeyDown={onKeyDown}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onClickCapture={onClickCapture}
              style={{
                maskImage: railMask,
                WebkitMaskImage: railMask,
                maskRepeat: "no-repeat",
                WebkitMaskRepeat: "no-repeat",
              }}
              className="no-scrollbar flex cursor-grab gap-5 overflow-x-auto px-6 pb-20 [--edge-fade:40px] active:cursor-grabbing snap-x snap-proximity touch-pan-x lg:px-8 lg:[--edge-fade:64px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-orange"
            >
              {/* priority={i === 0} only -- was i < 4. Lighthouse's own LCP element trace confirms
                  the homepage's real LCP candidate is the Hero's logo image, never one of these
                  rail cards, so fetchPriority="high" on 4 external supplier images simultaneously
                  was pure contention against that element's own fetch, not a contribution to LCP. */}
              {items.map((item, i) => {
                const href = item.kind === "collection" ? item.href : item.product.href;
                const key = item.kind === "collection" ? item.href : item.product.id;
                return (
                  <RevealItem key={key} className={CARD_WIDTH}>
                    {item.kind === "collection" ? (
                      <ShopPreviewCollectionCard item={item} priority={i === 0} reduce={!!reduce} onPrefetch={() => router.prefetch(href)} />
                    ) : (
                      <ShopPreviewCard
                        product={item.product}
                        fallback={item.fallback}
                        priority={i === 0}
                        reduce={!!reduce}
                        onPrefetch={() => router.prefetch(href)}
                      />
                    )}
                  </RevealItem>
                );
              })}

              <RevealItem className={CARD_WIDTH}>
                <Link
                  href="/shop"
                  className="group flex aspect-[4/5] w-full flex-col items-start justify-end overflow-hidden rounded-2xl bg-ink-950 p-6"
                >
                  <span className="text-gradient font-display text-lg font-semibold">
                    Explore the full collection
                  </span>
                  <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-white transition-transform duration-200 ease-[var(--ease-premium)] group-hover:translate-x-0.5">
                    Explore All Products
                    <ArrowRight className="size-3.5" weight="bold" />
                  </span>
                </Link>
              </RevealItem>
            </div>
          </RevealGroup>

          <AnimatePresence>
            {canScrollRight && (
              <motion.button
                key="rail-right"
                type="button"
                aria-label="Scroll to see more products"
                onClick={() => scrollByAmount(1)}
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.85 }}
                transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                className="absolute right-4 top-1/2 hidden size-12 -translate-y-1/2 items-center justify-center rounded-full bg-white text-ink-900 shadow-lg transition-transform hover:scale-105 sm:flex lg:right-8"
              >
                <CaretRight className="size-5" weight="bold" />
              </motion.button>
            )}
            {!canScrollRight && canScrollLeft && (
              <motion.button
                key="rail-left"
                type="button"
                aria-label="Scroll back"
                onClick={() => scrollByAmount(-1)}
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.85 }}
                transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                className="absolute left-4 top-1/2 hidden size-12 -translate-y-1/2 items-center justify-center rounded-full bg-white text-ink-900 shadow-lg transition-transform hover:scale-105 sm:flex lg:left-8"
              >
                <CaretLeft className="size-5" weight="bold" />
              </motion.button>
            )}
          </AnimatePresence>
        </div>
      </Container>
    </section>
  );
}

/** Phase 3 (2026-12-23) -- geographic/supplier image failure resilience: a real customer whose
 *  location can't reach a given supplier CDN sees ProductImage's onError fire for this tile's
 *  photo. Rather than the generic "Image coming soon" icon (still correct everywhere else on the
 *  site), the WHOLE tile morphs into the same honest collection-card presentation a curated
 *  collection slot already uses -- this product's own category's approved photo, real label, real
 *  cheapest-in-category price and real category link (homepageFeatured.ts's `fallback`), never a
 *  mismatched price/photo borrowed from a different product. Falls back to ProductImage's own icon
 *  only if that category has no approved photo at all (`fallback === null`). The href only ever
 *  changes once, driven by `imageFailed` flipping during initial load -- by the time a customer
 *  could plausibly click, the state has already settled, so this never rewrites the destination
 *  underneath an in-flight navigation. */
function ShopPreviewCard({
  product,
  fallback,
  priority,
  reduce,
  onPrefetch,
}: {
  product: ShopProduct;
  fallback: HomepageCollectionCard | null;
  priority: boolean;
  reduce: boolean;
  onPrefetch: () => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const showFallbackCard = imageFailed && fallback !== null;
  const href = showFallbackCard ? fallback.href : product.href;
  const imageSrc = showFallbackCard ? fallback.image : product.image;

  // Text lives inside its own solid white card (not floating on the section's dark-to-light
  // gradient) so it stays legible regardless of exactly where that gradient sits behind it.
  return (
    <Link
      href={href}
      onMouseEnter={onPrefetch}
      onFocus={onPrefetch}
      draggable={false}
      className="group block select-none overflow-hidden rounded-2xl bg-white shadow-[0_24px_60px_-28px_rgba(0,0,0,0.55)]"
    >
      <div className="relative aspect-[4/5] w-full overflow-hidden bg-canvas">
        <ViewTransition name={`product-${product.id}`}>
          {/* key={imageSrc}: swapping from the product's own (failed) photo to the category's
           *  fallback photo is a genuinely different image, not a prop tweak on the same one --
           *  remounting gives it ProductImage's own fresh `failed` state so the fallback photo
           *  gets a real, un-prejudiced load attempt instead of inheriting the first photo's
           *  already-failed status. */}
          <ProductImage
            key={imageSrc ?? "none"}
            src={imageSrc}
            alt={showFallbackCard ? `${fallback.label} collection` : product.name}
            sizes="(min-width: 1280px) 23vw, (min-width: 1024px) 29vw, (min-width: 640px) 46vw, 82vw"
            priority={priority}
            className={`object-cover transition-transform duration-200 ease-[var(--ease-premium)] ${reduce ? "" : "group-hover:scale-[1.02]"}`}
            fallbackSubtitle={showFallbackCard ? null : product.brandName}
            onFail={() => setImageFailed(true)}
          />
        </ViewTransition>
      </div>
      <div className="p-4">
        {showFallbackCard ? (
          <>
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">Shop the collection</p>
            <h3 className="mt-1 line-clamp-2 h-[3rem] font-display font-semibold text-ink-900">{fallback.label}</h3>
            <p className="mt-1 text-sm font-semibold text-ink-900">
              {fallback.startingPrice !== null ? (
                <>
                  {fallback.isBlankPurchasable ? "Blank from" : "From"} {formatUnitPrice(fallback.startingPrice)}
                  <span className="font-normal text-muted"> / {fallback.priceUnit}</span>
                </>
              ) : (
                <span className="font-normal text-muted">Explore the collection</span>
              )}
            </p>
            <span className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-ink-900 transition-transform duration-200 ease-[var(--ease-premium)] group-hover:translate-x-0.5">
              Explore {fallback.label}
              <ArrowRight className="size-3.5" weight="bold" />
            </span>
          </>
        ) : (
          <>
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">{product.categoryName}</p>
            <h3 className="mt-1 line-clamp-2 h-[3rem] font-display font-semibold text-ink-900">{product.name}</h3>
            <p className="mt-1 text-sm font-semibold text-ink-900">
              {product.startingPrice !== null ? (
                <>
                  {/* "Blank from" only when genuinely true (product.isBlankPurchasable) -- this
                   *  branch (the normal, not-yet-failed product card) was the one real surface
                   *  still missing this check: the collection-fallback and collection-card
                   *  branches on this same page already had it. Found 2026-12-23 via a live
                   *  report that the homepage still showed plain "From $4.99 / unit". */}
                  {product.isBlankPurchasable ? "Blank from" : "From"} {formatUnitPrice(product.startingPrice)}
                  <span className="font-normal text-muted"> / {product.priceUnit}</span>
                </>
              ) : product.priceStatus === "quote_required" ? (
                <span className="font-normal text-muted">Quote required</span>
              ) : (
                <span className="font-normal text-muted">Price unavailable</span>
              )}
            </p>
            <span className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-ink-900 transition-transform duration-200 ease-[var(--ease-premium)] group-hover:translate-x-0.5">
              View Product
              <ArrowRight className="size-3.5" weight="bold" />
            </span>
          </>
        )}
      </div>
    </Link>
  );
}

/** A collection tile -- used wherever a curated homepage slot has real, approved category
 *  photography but no single product's own photo is reliable yet (see homepageFeatured.ts). The
 *  "Shop the collection" eyebrow is deliberate: it's the one visual cue that tells a customer this
 *  photo represents the whole category, not one specific garment -- never letting a category shot
 *  pass as an individual product's own photography. */
function ShopPreviewCollectionCard({
  item,
  priority,
  reduce,
  onPrefetch,
}: {
  item: HomepageCollectionCard;
  priority: boolean;
  reduce: boolean;
  onPrefetch: () => void;
}) {
  return (
    <Link
      href={item.href}
      onMouseEnter={onPrefetch}
      onFocus={onPrefetch}
      draggable={false}
      className="group block select-none overflow-hidden rounded-2xl bg-white shadow-[0_24px_60px_-28px_rgba(0,0,0,0.55)]"
    >
      <div className="relative aspect-[4/5] w-full overflow-hidden bg-canvas">
        <ProductImage
          src={item.image}
          alt={`${item.label} collection`}
          sizes="(min-width: 1280px) 23vw, (min-width: 1024px) 29vw, (min-width: 640px) 46vw, 82vw"
          priority={priority}
          className={`object-cover transition-transform duration-200 ease-[var(--ease-premium)] ${reduce ? "" : "group-hover:scale-[1.02]"}`}
        />
      </div>
      <div className="p-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">Shop the collection</p>
        <h3 className="mt-1 line-clamp-2 h-[3rem] font-display font-semibold text-ink-900">{item.label}</h3>
        <p className="mt-1 text-sm font-semibold text-ink-900">
          {item.startingPrice !== null ? (
            <>
              {/* "Blank from" only when genuinely true (item.isBlankPurchasable) -- added
               *  2026-12-23 after "Blank from $0.35" was found on Business Printing, which has no
               *  unprinted version to sell at all. Plain "From $X" for a print-inclusive
               *  category's price, matching the subcategory listing banner's own same logic. */}
              {item.isBlankPurchasable ? "Blank from" : "From"} {formatUnitPrice(item.startingPrice)}
              <span className="font-normal text-muted"> / {item.priceUnit}</span>
            </>
          ) : (
            <span className="font-normal text-muted">Explore the collection</span>
          )}
        </p>
        <span className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-ink-900 transition-transform duration-200 ease-[var(--ease-premium)] group-hover:translate-x-0.5">
          Explore {item.label}
          <ArrowRight className="size-3.5" weight="bold" />
        </span>
      </div>
    </Link>
  );
}
