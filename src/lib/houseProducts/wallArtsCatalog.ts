// Round 4 Phase 2: Wall Arts, Maple's new personalized canvas-print category. Flagship product:
// Custom Canvas Prints. No real per-size/depth/frame pricing has been confirmed with a supplier
// yet (unlike the apparel/drinkware lines, this is a brand-new line with no existing cost data),
// so this ships as a genuine, browsable, quote-only product -- same honest pattern already used
// for "Photo Panels" (catalogue.ts) and other VistaPrint-researched-but-unpriced product types --
// rather than inventing a price or fabricating Maple-specific production specs. The candidate
// sizes/depths/frames below come from real, disclosed competitor research (VistaPrint's own
// published canvas-print configurator, see docs/round4-progress.md Phase 1), presented as common
// sizes Maple can discuss, not as confirmed in-house specs -- the exact same framing this
// codebase already uses for "Photo Panels"' sizes list.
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
      "frame and ready to hang. Tell us your preferred size, orientation (portrait, landscape or " +
      "square), canvas depth and frame finish, and attach your photo — we'll confirm the best " +
      "options for your image and send a firm quote within one business day.",
    images: [],
    colours: [],
    sizes: [],
    variants: [],
    priceTiers: null,
    startingPrice: null,
    printRuleVersion: "house-v1-vistaprint-2026-12-27",
    houseProductKind: "quote-only",
    quoteOnlyInfo: {
      sizes: ["8\"x8\"", "8\"x12\"", "12\"x12\"", "12\"x16\"", "16\"x20\"", "16\"x24\"", "24\"x36\" (common sizes we can discuss — tell us if you need something different)"],
      materials: [
        "0.75\" slim depth or 1.5\" gallery-style depth",
        "Unframed, or framed in black, white or natural wood (frame choice depends on the depth you pick)",
        "Portrait, landscape or square orientation",
      ],
    },
  },
];
