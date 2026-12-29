// Round 4B Phase 5 -- the owner restored three named Studio modes (verbatim in
// docs/round4b-acceptance-requirements.md) after they were lost to an earlier context compaction:
//   MODE A -- PRODUCT REFERENCE STUDIO: real product photography for this exact placement.
//   MODE B -- PRODUCT TEMPLATE STUDIO: no photo, but a verified shape/geometry exists (rectangular,
//             cylindrical wrap, an irregular but verified outline) -- clearly labeled illustrative.
//   MODE C -- BLANK STUDIO: no photo and no verified geometry -- a clean editable workspace, staff
//             confirms placement, never presented as an accurate physical proof.
//
// This does NOT introduce a second classification system alongside productDecorationProfile.ts's
// existing SupportStatus/usesPlacementPreview/backgroundKindFor -- every Studio location was
// already, independently, exactly one of these three things; this file only names which one, from
// data that already exists, so the distinction the owner asked for is visible to the customer and
// testable, instead of collapsing B and C into one "Placement Preview" badge.
import type { DecorationLocation } from "./productDecorationProfile";
import { backgroundKindFor, GENERIC_PLACEMENT_MOCKUP } from "./printAreas";

export type StudioMode = "A" | "B" | "C";

// Every backgroundKindFor() result that renders a dedicated, shape-specific illustration -- a real
// drawn template (sleeve panel, interior collar, a flat card/sheet/wrap at its own real aspect) --
// rather than either real garment photography or the plain "photo not yet available" placeholder
// card. Each of these already carries a label baked into its own SVG (see printAreas.ts's
// printPieceSchematicSvg/innerNeckSchematicSvg/sleeveSchematicSvg/stickerIllustrationSvg/
// drinkwareWrapIllustrationSvg) and a real PRINT_AREAS box drawn on top -- exactly Mode B's
// "verified shapes/geometry... clearly label illustrative templates."
const VERIFIED_TEMPLATE_KINDS = new Set<ReturnType<typeof backgroundKindFor>>([
  "inner-neck-schematic",
  "sleeve-left-schematic",
  "sleeve-right-schematic",
  "card-front-flat",
  "card-back-flat",
  "postcard-front-flat",
  "postcard-back-flat",
  "flyer-front-flat",
  "flyer-back-flat",
  "poster-flat",
  "mug-wrap-flat",
  "banner-flat",
  "sticker-face-flat",
  "canvas-flat",
  "engraving-flat",
  "sheet-front-flat",
  "sheet-back-flat",
]);

/** Pure classifier -- same inputs decorationProfileFor()/backgroundUrlFor() already computed for
 *  this location, no new fabricated data. `mockupUrl` is the caller's own already-resolved
 *  backgroundUrlFor() result for this exact location, passed in (rather than re-derived here) so
 *  this can never drift out of sync with what's actually on screen -- but ONLY a "front-photo"/
 *  "back-photo" kind location can ever actually be showing a real photo there; every schematic kind
 *  (sleeve/inner-neck/flat-piece) always returns its own drawn illustration from backgroundUrlFor
 *  regardless of mockupUrl, so a non-null, non-generic mockupUrl for one of THOSE kinds is still a
 *  template, not a photo -- checking kind first is what avoids misreading "Left Sleeve" as Mode A
 *  just because its schematic data: URI happens to be non-null and isn't the generic silhouette. */
export function studioModeFor(location: Pick<DecorationLocation, "usesPlacementPreview" | "viewType">, mockupUrl: string | null): StudioMode {
  if (!location.usesPlacementPreview) return "A";
  const kind = backgroundKindFor(location.viewType);
  const isPhotoKind = kind === "front-photo" || kind === "back-photo";
  if (isPhotoKind && mockupUrl && mockupUrl !== GENERIC_PLACEMENT_MOCKUP) return "A";
  return VERIFIED_TEMPLATE_KINDS.has(kind) ? "B" : "C";
}

export const STUDIO_MODE_BADGE: Record<StudioMode, string> = {
  A: "Product Photo",
  B: "Illustrative Template",
  C: "Design Only",
};

/** Customer-facing explanation, shown once per active location (not repeated per object) --
 *  Mode C's wording matches the owner's own restored example almost verbatim ("Design your
 *  artwork here. Our team will confirm placement and send a proof before production."), since that
 *  specific sentence was given as the required copy, not just a requirement to paraphrase. */
export const STUDIO_MODE_EXPLANATION: Record<StudioMode, string> = {
  A: "You're positioning your design directly on a real product photo for this placement.",
  B: "Illustrative template, not a photo of your exact product — our team confirms exact placement before production.",
  C: "Design your artwork here. Our team will confirm placement and send a proof before production.",
};
