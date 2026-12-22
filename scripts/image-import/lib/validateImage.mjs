// Confirms a downloaded file is actually a decodable image before it's ever trusted -- a real
// failure mode for bulk archives/scraped downloads is an HTML error page or a zero-byte stub saved
// with a .jpg extension, which would otherwise pass straight through as "a real product photo."
import sharp from "sharp";

const MIN_DIMENSION = 50; // Below this, it's almost certainly a tracking pixel or corrupt partial download, not product photography.

/** @returns {Promise<{ ok: true, width: number, height: number, format: string } | { ok: false, reason: string }>} */
export async function validateImage(buffer) {
  if (!buffer || buffer.length === 0) return { ok: false, reason: "empty file" };
  try {
    const meta = await sharp(buffer).metadata();
    if (!meta.width || !meta.height) return { ok: false, reason: "no decodable dimensions" };
    if (meta.width < MIN_DIMENSION || meta.height < MIN_DIMENSION) {
      return { ok: false, reason: `too small (${meta.width}x${meta.height}) to be real product photography` };
    }
    return { ok: true, width: meta.width, height: meta.height, format: meta.format ?? "unknown" };
  } catch (err) {
    return { ok: false, reason: `not a decodable image: ${err.message}` };
  }
}
