import { existsSync, readdirSync } from "fs";
import path from "path";

const SUBCATEGORY_IMAGES_DIR = path.join(process.cwd(), "public", "images", "products", "subcategories");

/** Resolves a subcategory listing-tile photo. Falls back to another real photo already shot for
 *  that category when this specific subcategory doesn't have one yet, rather than linking to a
 *  file that doesn't exist (which 400s through Next/Image's optimizer and shows a broken image to
 *  every visitor). Returns null only when the category has no photography at all yet — callers
 *  should render a non-photo placeholder tile in that case instead of an <Image>.
 *
 *  Checks both .webp and .jpg: a batch re-encode (Phase 5, 2026-12-24) converted each source photo
 *  to whichever format was objectively smaller for that specific image (WebP doesn't always beat
 *  an already-well-compressed JPEG at matching quality) -- the two extensions coexist by design,
 *  never both for the same photo. */
const PHOTO_EXTENSIONS = [".webp", ".jpg"];

export function resolveSubcategoryImage(categorySlug: string, subcategorySlug: string): string | null {
  const dir = path.join(SUBCATEGORY_IMAGES_DIR, categorySlug);
  for (const ext of PHOTO_EXTENSIONS) {
    const exact = `${subcategorySlug}${ext}`;
    if (existsSync(path.join(dir, exact))) {
      return `/images/products/subcategories/${categorySlug}/${exact}`;
    }
  }
  if (!existsSync(dir)) return null;
  const files = readdirSync(dir);
  const fallback = PHOTO_EXTENSIONS.map((ext) => files.find((f) => f.toLowerCase().endsWith(ext))).find(Boolean);
  return fallback ? `/images/products/subcategories/${categorySlug}/${fallback}` : null;
}
