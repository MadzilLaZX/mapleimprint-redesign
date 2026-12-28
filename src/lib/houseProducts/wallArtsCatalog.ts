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
// Round 4B Phase 4, Priority 2: real product photography still doesn't exist for this brand-new
// line, but the owner has now approved a set of original, AI-generated illustrative mockups (see
// docs/wall-arts-image-generation-brief.md) showing a generic, non-identifiable landscape photo on
// a real, disclosed configuration (size/depth/frame from canvasPrintOptions below, never invented).
// These are honest illustrative visualizations, not photographs of an actual completed customer
// order -- every one of them shows the same placeholder scene, never a real customer's own photo.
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
    images: [
      { url: "/images/products/subcategories/wall-arts/canvas-prints-front.webp", colourName: null, imageType: "front" },
      { url: "/images/products/subcategories/wall-arts/canvas-prints-angled.webp", colourName: null, imageType: "angled" },
      { url: "/images/products/subcategories/wall-arts/canvas-prints-framed.webp", colourName: null, imageType: "framed" },
      { url: "/images/products/subcategories/wall-arts/canvas-prints-edge-detail.webp", colourName: null, imageType: "edge-wrap" },
      { url: "/images/products/subcategories/wall-arts/canvas-prints-black-frame.webp", colourName: null, imageType: "finish" },
      { url: "/images/products/subcategories/wall-arts/canvas-prints-collage.webp", colourName: null, imageType: "collage" },
      { url: "/images/products/subcategories/wall-arts/canvas-prints-room.webp", colourName: null, imageType: "room" },
    ],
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

/** Round 5 Phase 4: the same real, disclosed size list CanvasPrintConfigurator.tsx offers on the
 *  product page, now also readable from Studio (CanvasResizeEditor) so an in-progress design can
 *  change size without starting over -- never a second, independently-maintained list. */
export function canvasPrintSizesFor(productSlug: string): string[] {
  return WALL_ARTS_CATALOGUE.find((p) => p.slug === productSlug)?.quoteOnlyInfo?.sizes ?? [];
}

/** "8"x8"" / "16"x20"" -> {widthIn, heightIn} -- parses the real VistaPrint-researched size
 *  strings in quoteOnlyInfo.sizes, never a separately hand-entered number. Shared by
 *  CanvasPrintConfigurator.tsx (picking a size before Studio) and CanvasResizeEditor.tsx (changing
 *  size from inside an existing Studio session) so the two can never silently drift apart. */
export function parseSizeIn(size: string): { widthIn: number; heightIn: number } {
  const match = size.match(/(\d+(?:\.\d+)?)"?\s*x\s*(\d+(?:\.\d+)?)"?/i);
  if (!match) return { widthIn: 16, heightIn: 20 };
  return { widthIn: Number(match[1]), heightIn: Number(match[2]) };
}
