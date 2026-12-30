import { CANDIDATE_WIDTHS } from "@/lib/images/responsiveWidths";

const WIDTHS: readonly number[] = CANDIDATE_WIDTHS;

/** Undefined for anything other than a local `/images/...` path -- an absolute URL (e.g. one of
 *  PopularCategories.tsx's picsum.photos placeholder picks, still awaiting real photography) has
 *  no pre-generated local variants, and naively slicing at its last "." mangles the URL itself
 *  (picsum.photos's own domain dot gets mistaken for a file extension). Those render with plain
 *  `src`, exactly as they did before this component existed -- no regression, just no responsive
 *  savings for a placeholder that was never going to get sharp-generated variants anyway. */
function variantSrcSet(src: string): string | undefined {
  if (!src.startsWith("/")) return undefined;
  const ext = src.slice(src.lastIndexOf("."));
  const base = src.slice(0, -ext.length);
  return WIDTHS.map((w) => `${base}-${w}w.webp ${w}w`).join(", ");
}

type BaseProps = {
  /** A path under /public/images/** that generateResponsiveHomepageImages.mjs has pre-generated
   *  WebP variants for -- NOT for supplier/remote-hosted product photography (use ProductImage for
   *  that; this component has no fallback/broken-image handling, deliberately, since these are
   *  known-reliable, locally-committed static assets, never a third-party CDN). */
  src: string;
  alt: string;
  sizes: string;
  className?: string;
  priority?: boolean;
};

type FillProps = BaseProps & { fill: true; width?: never; height?: never };
type FixedProps = BaseProps & { fill?: false; width: number; height: number };

/**
 * A plain `<picture>`/`<img>` responsive-image primitive for the homepage's own static local
 * category/solution/work photography -- next/image can't give these real responsive `srcset`
 * savings here because `next.config.ts`'s `images.unoptimized: true` (the Vercel Image
 * Optimization quota is already exhausted) makes it emit a single full-size `src` with no srcset
 * at all, silently stranding every `sizes` prop already written throughout these components. This
 * renders the real pre-generated WebP variants (generateResponsiveHomepageImages.mjs) via native
 * `srcset`/`sizes` instead, so the browser picks a file sized to its actual viewport -- zero
 * Vercel Image Optimization usage, since every file already exists as a static asset.
 *
 * Mirrors next/image's own `fill` vs. fixed width/height API shape closely (same prop names) so
 * swapping an existing `<Image>` usage for one of these pre-processed assets is close to a 1:1
 * replacement. No onError/broken-image fallback (see the `src` prop's own doc comment above for
 * why that's a deliberate omission here, not an oversight).
 */
export function ResponsiveImage(props: FillProps | FixedProps) {
  const { src, alt, sizes, className, priority } = props;
  const srcSet = variantSrcSet(src);
  const loading = priority ? undefined : "lazy";
  const fetchPriority = priority ? "high" : undefined;

  if (props.fill) {
    return (
      <img
        src={src}
        srcSet={srcSet}
        sizes={sizes}
        alt={alt}
        loading={loading}
        fetchPriority={fetchPriority}
        decoding="async"
        className={className}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
      />
    );
  }

  return (
    <img
      src={src}
      srcSet={srcSet}
      sizes={sizes}
      alt={alt}
      width={props.width}
      height={props.height}
      loading={loading}
      fetchPriority={fetchPriority}
      decoding="async"
      className={className}
    />
  );
}
