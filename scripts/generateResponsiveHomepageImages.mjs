// Round 6 Phase 4 (homepage performance): pre-generates build-time responsive WebP variants for
// the homepage's own static local category/solution/work photography, so the browser downloads a
// size appropriate to the actual rendered width instead of always the full source file -- without
// consuming any Vercel Image Optimization quota (next.config.ts's `images.unoptimized: true` is a
// disclosed, deliberate choice made because that quota is already exhausted; this script works
// around it with plain pre-built files instead of asking for more quota).
//
// Real measured evidence this was worth doing (CI run 52847832348, homepage-only Lighthouse,
// median of 3 mobile runs): of the homepage's 1,676 KiB total network weight, images alone were
// 1,346 KiB (80%) across just 15 requests -- by far the single largest lever available for the
// mobile LCP target, more than JS (225 KiB) or main-thread work (~1ms, negligible).
//
// Deliberately NOT a generic "walk all of public/images" scanner -- scope is the fixed, explicit
// list of images actually rendered by the homepage's own section components (PopularCategories,
// ShopByNeed, BusinessSolutions, OurWorkPreview), matching Phase 4's own scope. Never overwrites
// or modifies the original source file; every output is a new "<name>-<width>w.webp" sibling.
//
// Heavy image processing must run remotely (this machine's standing 16GB-ceiling rule) --
// this script is meant to be invoked by a GitHub Actions job, never on the developer's own
// machine. See .github/workflows/generate-responsive-images.yml.
import { readFile, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { CANDIDATE_WIDTHS } from "../src/lib/images/responsiveWidths.ts";

const ROOT = path.join(process.cwd(), "public", "images");

// Widths chosen to cover every breakpoint these images actually render at (see each component's
// own `sizes` prop): a 390px phone showing a ~76vw card, a 768px tablet showing ~45vw, up to a
// 1920px desktop showing ~29vw of a ~1850px-wide container. Every source gets all four suffixes
// unconditionally (`withoutEnlargement` below means a candidate wider than the source's own
// intrinsic width simply yields a file at the source's native width, never an upscale) -- this
// keeps the fixed four-suffix naming convention exact and predictable for
// src/components/ui/ResponsiveImage.tsx to consume, rather than making it probe the filesystem to
// discover which widths exist for a given source. The width list itself lives in
// src/lib/images/responsiveWidths.ts, the one shared source of truth between this script and that
// component -- imported here, never redefined, so the two can't drift apart.
const QUALITY = 82; // matches this repo's established WebP re-encode convention (convertToWebp.mjs)

const SOURCES = [
  // PopularCategories.tsx
  "popular/staff-polos.jpg",
  "popular/custom-hoodies.jpg",
  "popular/event-banners.jpg",
  "popular/business-cards.jpg",
  // ShopByNeed.tsx (PRODUCT_CATEGORIES covers, src/lib/constants.ts)
  "products/custom-apparel.jpg",
  "products/workwear-uniforms.jpg",
  "products/hats-accessories.jpg",
  "products/business-printing.jpg",
  "products/signs-banners.jpg",
  "products/stickers-labels.jpg",
  "products/drinkware.jpg",
  "products/gifts-promo.jpg",
  "products/packaging.jpg",
  "products/events-invitations.jpg",
  "products/personalized-engraving.jpg",
  "products/wall-arts.webp",
  // BusinessSolutions.tsx -- NOT src/lib/constants.ts's separate SOLUTIONS array (that one is
  // for /solutions/[audience] pages, never rendered by the homepage).
  "solutions/business-solutions.jpg",
  // OurWorkPreview.tsx
  "our-work/laser-engraving-action.jpg",
  "our-work/fabric-stack.jpg",
  "our-work/embroidery-thread.jpg",
  "our-work/dtf-dtg-printing.jpg",
  "our-work/sublimation-process.jpg",
  "our-work/premium-metal-card.jpg",
];

async function exists(p) {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const force = process.argv.includes("--force");
  let generated = 0;
  let skipped = 0;

  for (const rel of SOURCES) {
    const absSrc = path.join(ROOT, rel);
    const ext = path.extname(rel);
    const base = rel.slice(0, -ext.length);
    const buffer = await readFile(absSrc);

    for (const width of CANDIDATE_WIDTHS) {
      const outRel = path.join(ROOT, `${base}-${width}w.webp`);
      if (!force && (await exists(outRel))) {
        skipped++;
        continue;
      }
      const resized = await sharp(buffer).resize({ width, withoutEnlargement: true }).webp({ quality: QUALITY }).toBuffer();
      await writeFile(outRel, resized);
      generated++;
      console.log(`wrote ${path.relative(process.cwd(), outRel)} (${resized.length} bytes)`);
    }
  }

  console.log(`\nDone. ${generated} variant(s) written, ${skipped} already present (use --force to regenerate).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
