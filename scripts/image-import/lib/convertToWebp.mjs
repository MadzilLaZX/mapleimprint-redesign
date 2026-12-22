import sharp from "sharp";

/** Re-encodes to WebP at a quality that's visually lossless for product photography while still
 *  shrinking file size meaningfully (matches this repo's own prior WebP re-encodes -- see the
 *  "Re-encode the two static logo assets as WebP" commit). Never upscales or crops -- product
 *  positioning/framing is preserved exactly as delivered. */
export async function convertToWebp(buffer, { quality = 82 } = {}) {
  return sharp(buffer).webp({ quality }).toBuffer();
}
