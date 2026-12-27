// Round 4 Phase 2-3: Wall Arts, Maple's new personalized canvas-print category. Flagship product:
// Custom Canvas Prints. No real per-size/depth/frame pricing has been confirmed with a supplier
// yet (unlike the apparel/drinkware lines, this is a brand-new line with no existing cost data),
// so this ships as houseProductKind "canvas-print": a real Studio editor (CanvasPrintConfigurator
// + a "canvas-face" print location, see canvasPrintCustomization.ts) that still requiresQuote
// throughout -- a step up from a plain "quote-only" info card (which never reaches Studio at all),
// but no price is ever shown or fabricated anywhere in the flow. The candidate sizes/depths/frames
// below come from real, disclosed competitor research (VistaPrint's own published canvas-print
// configurator, see docs/round4-progress.md Phase 1), presented as common options Maple can
// discuss, not as confirmed in-house specs -- the exact same framing this codebase already uses
// for "Photo Panels"' (catalogue.ts) sizes list.
//
// Framed canvas, photo posters, acrylic/metal wall art, multi-panel canvas and photo plaques were
// all investigated (Phase 2) but have no confirmed Maple-producible specs yet, so none of them are
// listed here -- only a real, sellable product belongs in the catalogue (never an empty category).
//
// No real product photography exists yet for this brand-new line -- images is deliberately empty
// rather than borrowing an unrelated photo or fabricating one. Tracked as an owner action item in
// docs/reports/studio-image-coverage.xlsx once Phase 14 is built.
import type { CatalogueProduct } from "@/lib/products";

export const WALL_ARTS_CATALOGUE: CatalogueProduct[] = [
  {
    slug: "custom-canvas-prints",
    name: "Custom Canvas Prints",
    brandName: "Maple Imprint",
    categorySlug: "wall-arts",
    subcategorySlug: "canvas-prints",
    description:
      "Turn your own photo into a gallery-quality canvas print, stretched over a real wooden " +
      "frame and ready to hang. Pick your size, canvas depth and frame finish, then position your " +
      "photo right here in Maple Studio — we'll confirm the best options for your image and send " +
      "a firm quote within one business day.",
    images: [],
    colours: [],
    sizes: [],
    variants: [],
    priceTiers: null,
    startingPrice: null,
    printRuleVersion: "house-v1-vistaprint-2026-12-27",
    houseProductKind: "canvas-print",
    quoteOnlyInfo: {
      sizes: ["8\"x8\"", "8\"x12\"", "12\"x12\"", "12\"x16\"", "16\"x20\"", "16\"x24\"", "24\"x36\""],
    },
    canvasPrintOptions: {
      depths: ["0.75\" Slim Depth", "1.5\" Gallery Depth"],
      frames: ["Unframed", "Black Frame", "White Frame", "Natural Wood Frame"],
    },
  },
];

/** Round 4B Phase 4, priority 8 (non-destructive configuration changes): lets Studio's
 *  CanvasOptionsEditor offer the real, disclosed depth/frame choices for a canvas project without
 *  duplicating them -- the same list CanvasPrintConfigurator.tsx reads from, never a second list
 *  that could drift out of sync. */
export function canvasPrintOptionsFor(productSlug: string): { depths: string[]; frames: string[] } | null {
  return WALL_ARTS_CATALOGUE.find((p) => p.slug === productSlug)?.canvasPrintOptions ?? null;
}
