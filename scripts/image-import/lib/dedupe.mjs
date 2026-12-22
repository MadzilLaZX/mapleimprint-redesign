// Exact-content duplicate detection via SHA-256 of the raw file bytes. A supplier legitimately
// reusing one photo across multiple colour/view entries (confirmed happens in our own catalogue --
// see homepageFeatured.ts's note on shared subcategory stock images) shouldn't become multiple
// copies of the same bytes on disk; every sourceUrl that hashes identically shares one physical
// hosted file in the manifest.
import { createHash } from "node:crypto";

export function hashBuffer(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}
