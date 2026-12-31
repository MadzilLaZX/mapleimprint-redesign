import { createStudioClient, DESIGN_UPLOADS_BUCKET } from "@/lib/studio/supabaseClient";
import { uploadToDrive } from "@/lib/automation/drive";
import { detectFileType, matchesDeclaredType, type DetectedFileType } from "@/lib/uploads/detectFileType";

// The one shared upload path both /api/studio/upload (Studio canvas images) and /api/upload (the
// quote wizard's file-attach step) write through — previously these were two unconnected systems:
// Studio wrote raster-only files into the Supabase `design-uploads` bucket with no tracking row at
// all, while the quote flow wrote a much wider format set straight to Google Drive and never
// touched Supabase. Every upload now lands in the same bucket and gets a real `Asset` row, so
// staff can trace any original file back to the session/design that produced it regardless of
// which form it came through — Drive is kept as a best-effort secondary mirror for quote-flow
// files only, not the source of truth, so staff's existing Drive-based review habit keeps working.

export type UploadCategory = "studio-image" | "production-file";

const CATEGORY_RULES: Record<UploadCategory, { maxBytes: number; allowed: DetectedFileType[] }> = {
  // Round 6 Phase 5 (2026-12-31): was 25MB, "unchanged from today's /api/studio/upload
  // behavior" -- but Vercel's own Functions platform (not Next.js, and not anything this app's
  // code controls) rejects any request body over 4.5MB with a generic FUNCTION_PAYLOAD_TOO_LARGE
  // 413 before this route handler -- and therefore this exact check -- ever runs (confirmed
  // against Vercel's own current docs, vercel.com/docs/errors/function_payload_too_large: "The
  // default request body limit is 4.5 MB"). A customer uploading a 5-20MB photo (ordinary for a
  // modern phone camera) would have seen that generic platform error instead of this file's own
  // friendly "under 25MB" message, despite genuinely being under the number shown to them. Lowered
  // to a value that leaves real headroom under the 4.5MB platform ceiling (multipart/form-data
  // framing overhead, any intermediary buffering) so the friendly message below is reachable for
  // every file this category will ever actually accept. SVG is deliberately excluded here too
  // (see detectFileType.ts's note on SVG being classification-only, not sanitization; Studio's
  // canvas still can't safely render arbitrary customer SVG).
  "studio-image": { maxBytes: 4 * 1024 * 1024, allowed: ["png", "jpeg"] },
  // NOT fixed here (different route, /api/upload, out of this phase's Studio scope) -- same
  // platform ceiling applies to this category too, and 100MB is overwhelmingly less reachable
  // than 25MB was, so this is a real, pre-existing, more severe version of the same gap. Lowering
  // it to fit would gut the actual promise this category exists for (accepting real native
  // AI/EPS/PSD/ZIP production files, typically several MB to tens of MB) rather than fix it --
  // the real fix is uploading large files directly to storage, bypassing this function's request
  // body entirely, which is a bigger change than this phase's scope. Flagged, not silently left
  // for someone to discover the same way this one was.
  "production-file": { maxBytes: 100 * 1024 * 1024, allowed: ["png", "jpeg", "pdf", "svg", "psd", "eps", "zip"] },
};

const EXTENSION_FOR: Record<DetectedFileType, string> = {
  png: "png",
  jpeg: "jpg",
  pdf: "pdf",
  zip: "zip",
  psd: "psd",
  eps: "eps",
  ai: "ai",
  svg: "svg",
  unknown: "bin",
};

// Stored as the Storage object's REAL Content-Type -- derived from `detected` (real magic-byte
// sniffing, already verified above), never from the browser-supplied `file.type`. A client fully
// controls that header value independent of the bytes it actually sends; trusting it here would
// let an uploaded SVG (allowed for production-file, and SVG is plain executable XML/script when a
// browser navigates to it directly, unlike when used via <img>) be served with whatever
// Content-Type the client chose, undermining the one thing standing between "this renders as an
// image" and "this executes as a live document" for a type this codebase already agreed to allow.
// octet-stream for SVG specifically (not image/svg+xml) means a direct navigation downloads/treats
// it as an opaque binary rather than rendering -- every current caller already treats the asset's
// `url` as a plain download link (`<a href target="_blank">`), never an `<img src>`, for exactly
// this file type, so this changes no legitimate current behavior.
const STORED_CONTENT_TYPE_FOR: Record<DetectedFileType, string> = {
  png: "image/png",
  jpeg: "image/jpeg",
  pdf: "application/pdf",
  zip: "application/zip",
  psd: "image/vnd.adobe.photoshop",
  eps: "application/postscript",
  ai: "application/postscript",
  svg: "application/octet-stream",
  unknown: "application/octet-stream",
};

export interface SaveUploadResult {
  assetId: string;
  /** Kept for internal bookkeeping/legacy reads (the Asset row still stores it) -- callers must
   *  NOT send this to the browser as the file's src/href. Use storageBucket/storagePath with
   *  getSignedAssetUrl() instead; see signedStorageUrl.ts's fail-secure contract. */
  publicUrl: string;
  storageBucket: string;
  storagePath: string;
  fileName: string;
  fileSize: number;
  driveLink: string | null;
}

export interface SaveUploadError {
  error: string;
  status: number;
}

function isError(x: SaveUploadResult | SaveUploadError): x is SaveUploadError {
  return "error" in x;
}
export { isError as isSaveUploadError };

export async function saveUpload(opts: {
  sessionToken: string;
  file: File;
  category: UploadCategory;
  /** True for quote-flow uploads (keeps staff's existing Drive-based review habit); false for
   *  Studio canvas images (never needed Drive, and mirroring every logo/graphic a customer drags
   *  onto a design would be pure noise in that folder). */
  mirrorToDrive: boolean;
}): Promise<SaveUploadResult | SaveUploadError> {
  const rules = CATEGORY_RULES[opts.category];

  if (opts.file.size > rules.maxBytes) {
    const maxMb = Math.round(rules.maxBytes / (1024 * 1024));
    return { error: `That file is too large. Please upload something under ${maxMb}MB.`, status: 422 };
  }

  const bytes = Buffer.from(await opts.file.arrayBuffer());
  const detected = detectFileType(bytes);
  const declaredExt = opts.file.name.split(".").pop()?.toLowerCase() ?? "";

  if (detected === "unknown" || !rules.allowed.includes(detected)) {
    return {
      error:
        opts.category === "studio-image"
          ? "We couldn't use this file type. Upload a PNG or JPG, or let Maple Imprint help prepare it."
          : "Unsupported file type. Allowed: AI, EPS, PDF, SVG, PNG, JPEG, PSD, ZIP.",
      status: 422,
    };
  }
  // Real content must match what the filename claims (beyond the one documented AI/PDF
  // ambiguity handled inside matchesDeclaredType) — this is the actual "validate real file type,
  // not just extension/claimed MIME" check; a mismatch here is a customer error (wrong/corrupted
  // file, or an extension that was changed), not a system failure, so this stays a 422.
  if (declaredExt && !matchesDeclaredType(detected, declaredExt)) {
    return {
      error: `This file's contents don't match its ".${declaredExt}" extension. Please re-export and try again.`,
      status: 422,
    };
  }

  const extension = EXTENSION_FOR[detected];
  const storagePath = `${opts.sessionToken}/${crypto.randomUUID()}.${extension}`;
  const supabase = createStudioClient(opts.sessionToken);

  const { error: uploadError } = await supabase.storage
    .from(DESIGN_UPLOADS_BUCKET)
    .upload(storagePath, bytes, { contentType: STORED_CONTENT_TYPE_FOR[detected], upsert: false });
  if (uploadError) {
    console.error("[uploads] storage upload failed:", uploadError);
    return { error: "We couldn't save this file. Try again, or let Maple Imprint help prepare it.", status: 502 };
  }

  const { data: urlData } = supabase.storage.from(DESIGN_UPLOADS_BUCKET).getPublicUrl(storagePath);

  const { data: assetRow, error: assetError } = await supabase
    .from("Asset")
    .insert({
      ownerSession: opts.sessionToken,
      originalFileName: opts.file.name,
      storageBucket: DESIGN_UPLOADS_BUCKET,
      storagePath,
      publicUrl: urlData.publicUrl,
      declaredMimeType: opts.file.type || null,
      detectedMimeType: detected,
      fileSizeBytes: bytes.byteLength,
      kind: "upload",
    })
    .select("id")
    .single();
  if (assetError || !assetRow) {
    // The file bytes are already safely in storage at this point — losing just the tracking row
    // would silently break traceability without the customer knowing anything went wrong, so
    // this is treated as a hard failure rather than degrading gracefully.
    console.error("[uploads] asset row insert failed:", assetError);
    return { error: "We couldn't save this file. Try again, or let Maple Imprint help prepare it.", status: 502 };
  }

  let driveLink: string | null = null;
  if (opts.mirrorToDrive) {
    try {
      const driveResult = await uploadToDrive(bytes, opts.file.name, opts.file.type || null);
      driveLink = driveResult?.webViewLink ?? null;
    } catch (err) {
      // Best-effort only — matches every other optional-integration pattern in this codebase
      // (notifyInquiry's Promise.allSettled, remove-background's graceful degradation). The file
      // is already safely stored in Supabase; Drive is a convenience mirror, never load-bearing.
      console.error("[uploads] Drive mirror failed (non-fatal):", err);
    }
  }

  return {
    assetId: assetRow.id,
    publicUrl: urlData.publicUrl,
    storageBucket: DESIGN_UPLOADS_BUCKET,
    storagePath,
    fileName: opts.file.name,
    fileSize: bytes.byteLength,
    driveLink,
  };
}
