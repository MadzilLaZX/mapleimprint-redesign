// Pure print-quality math, split out of Inspector.tsx's QualityFeedback (Round 5B Section 04-F)
// so the effective-resolution calculation is unit-testable without rendering a component or
// mocking an <img> load. The React half (Inspector.tsx) only loads the natural image size and
// hands the numbers here.

export const MIN_PRINT_PPI = 150;

/**
 * Effective print resolution (pixels per inch) for one image object, accounting for the full
 * chain the directive asked for: original pixel dimensions x the selected physical print-area
 * size x the actual visible crop. (Konva's own render scale/the Studio UI's own zoom level are
 * deliberately NOT inputs here -- those are view-time transforms of the same fixed physical
 * object/print-area dimensions, not a change to what's actually sent to production.)
 *
 * `cropWidthFraction` is a fraction of the source image's own pixel width that's actually
 * visible (CropModal.tsx's convention; null/undefined means uncropped, the full image is
 * visible) -- cropping in tight on a small region of a large photo reduces the VISIBLE pixel
 * count, even though the source file's total pixel count never changes, so this must be applied
 * before comparing against the printed size or a tightly-cropped low-detail region reads as
 * print-ready just because the original photo was large.
 */
export function effectivePrintPpi(
  naturalWidthPx: number,
  normalizedWidth: number,
  printAreaWidthIn: number,
  cropWidthFraction?: number | null,
): number {
  const visibleWidthPx = naturalWidthPx * (cropWidthFraction ?? 1);
  const printedWidthIn = normalizedWidth * printAreaWidthIn;
  return printedWidthIn > 0 ? visibleWidthPx / printedWidthIn : 0;
}

export function meetsMinPrintQuality(ppi: number): boolean {
  return ppi >= MIN_PRINT_PPI;
}
