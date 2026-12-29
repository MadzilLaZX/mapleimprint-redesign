// Product-family-aware print-location model (STUDIO V2 brief, "print location architecture must
// stop assuming APPAREL = T-SHIRT"). Every product maps to one ProductFamily, and every family has
// its own list of locations, each carrying a SupportStatus:
//
//   STANDARD        — real product photography exists for this location and Maple has already
//                      confirmed it's orderable. Fully automatic, exactly like today's front/back/
//                      left-chest.
//   REVIEW_REQUIRED — physically plausible and worth letting the customer design, but there is no
//                      real per-location photo for this exact garment and/or Maple hasn't confirmed
//                      production support. Shown with a generic "Placement Preview" illustration
//                      (never presented as real product photography) and a disclaimer that the
//                      Maple team confirms it before production.
//   UNAVAILABLE     — not shown at all.
//
// This intentionally does NOT invent supplier photography or claim confirmed production capability
// that hasn't been verified — see printAreas.ts's PLACEMENT_PREVIEW_GEOMETRY comment.

import type { DesignSideType } from "./types";
import { ENGRAVING_CATALOGUE_DRAFT } from "@/lib/houseProducts/engravingCatalogDraft";

export type SupportStatus = "STANDARD" | "REVIEW_REQUIRED" | "UNAVAILABLE";

export type ProductFamily = "tee" | "hoodie" | "jacket" | "joggers" | "headwear" | "accessory" | "business-card" | "postcard" | "flyer" | "poster" | "mug" | "banner" | "sticker" | "canvas" | "engraving" | "sheet";

// The 28 draft personalized-engraving product slugs (engravingCatalogDraft.ts) -- needed because
// categorySlug "personalized-engraving" is NOT exclusive to them: jotoGiftsCatalog.ts's real,
// LIVE sublimation gift products (coasters, kitchen towels, etc.) share the exact same
// categorySlug/subcategorySlug space (e.g. both use "kitchen-gifts"/"business-gifts"), so
// familyFor() can't tell these two product sets apart by category/subcategory alone -- the same
// "can't be told apart by that alone" problem preview3d.ts's accessoryKindFor() already solved by
// keying on productSlug instead. A blanket categorySlug-based "engraving" mapping would have
// silently hijacked the live Joto products' (correct, working) "accessory" Studio routing.
const ENGRAVING_SLUGS = new Set(ENGRAVING_CATALOGUE_DRAFT.map((p) => p.slug));

// Section 20: how a location's editing view is constructed, independent of its SupportStatus.
// Status answers "can the customer design this, and is it confirmed for production"; viewType
// answers "what does the workspace actually look like" — a location can be STANDARD and still use
// a *_PLACEMENT viewType (left-chest is a small box on the front photo), and REVIEW_REQUIRED
// locations aren't all the same shape (a sleeve needs a rotated box, inner neck needs a dedicated
// schematic, not just "the placement preview version of front"). Keeping these as two separate
// fields is what let the sleeve/inner-neck work in this pass slot in without touching every
// existing STANDARD location's rendering path.
export type LocationViewType =
  | "PRODUCT_FRONT"
  | "PRODUCT_BACK"
  | "PRODUCT_FRONT_PLACEMENT"
  | "PRODUCT_BACK_PLACEMENT"
  | "SLEEVE_LEFT_PLACEMENT"
  | "SLEEVE_RIGHT_PLACEMENT"
  | "INNER_NECK_SCHEMATIC"
  | "OUTER_NECK_PLACEMENT"
  | "HOOD_PLACEMENT"
  | "PANTS_LEG_PLACEMENT"
  | "CARD_FRONT_FLAT"
  | "CARD_BACK_FLAT"
  | "POSTCARD_FRONT_FLAT"
  | "POSTCARD_BACK_FLAT"
  | "FLYER_FRONT_FLAT"
  | "FLYER_BACK_FLAT"
  | "POSTER_FLAT"
  | "MUG_WRAP_FLAT"
  | "BANNER_FLAT"
  | "STICKER_FLAT"
  | "CANVAS_FLAT"
  | "ENGRAVING_FLAT"
  | "SHEET_FRONT_FLAT"
  | "SHEET_BACK_FLAT";

export interface DecorationLocation {
  id: DesignSideType;
  label: string;
  group: "core" | "sleeves" | "special";
  status: SupportStatus;
  viewType: LocationViewType;
  /** True when this location has no real per-location product photo and must render with the
   *  generic placement illustration rather than actual supplier photography. */
  usesPlacementPreview: boolean;
  requiresManualReview: boolean;
  productionNotes?: string;
}

export interface ProductDecorationProfile {
  family: ProductFamily;
  locations: DecorationLocation[];
}

/** categorySlug/subcategorySlug -> family, from the real slug set in the product catalogue
 *  (src/lib/generated/products.json). Anything not explicitly a hoodie/jogger/headwear/accessory
 *  falls back to "tee" — a torso garment with a conventional front/back/chest layout, which is
 *  true for every remaining subcategory (polos, button-ups, sweaters, workwear shirts, etc). */
export function familyFor(categorySlug: string, subcategorySlug: string, productSlug?: string): ProductFamily {
  // Checked first, before any categorySlug/subcategorySlug branch below -- see ENGRAVING_SLUGS'
  // own comment for why these 28 slugs can't be recognized by category/subcategory alone.
  if (productSlug && ENGRAVING_SLUGS.has(productSlug)) return "engraving";
  if (subcategorySlug === "hoodies-sweatshirts") return "hoodie";
  // Previously shared the "hoodie" family, which incorrectly offered "Hood" and "Pocket" decoration
  // locations on jackets -- most jackets have neither a hood nor a kangaroo pocket (that's a
  // hoodie-specific garment feature). Split into its own family below, reusing the SAME front/back/
  // chest/sleeve/neck print-area geometry every other upper-body family already shares (no new
  // physical dimensions invented) -- just without the two anatomically hoodie-only locations.
  if (subcategorySlug === "jackets-outerwear") return "jacket";
  if (subcategorySlug === "joggers-bottoms") return "joggers";
  if (subcategorySlug === "caps" || subcategorySlug === "beanies-toques") return "headwear";
  // STUDIO V4 brief's forward-looking flat-print/mug families — real marketing subcategories
  // already exist for these (business-printing/business cards, brochures & flyers, postcards,
  // posters; drinkware/mugs) but the live catalogue currently has zero actual products in them
  // (S&S Activewear, the only connected supplier, doesn't carry business printing or drinkware —
  // confirmed by checking generated/products.json directly). Mapped now so the moment real
  // products land in these subcategories, family/template/print-area resolution already works —
  // see PROJECT_NOTES.md for this being an explicit, honest "architecture ready, no live product
  // to test end-to-end yet" gap rather than a claim these are orderable today.
  if (subcategorySlug === "business-cards") return "business-card";
  // Postcards used to fall through to the "flyer" family (letter-size, 0.773 aspect) before a real
  // orderable postcard product existed — now that it does (6x4, 1.5 aspect), it gets its own family
  // so its print-area box matches its real dimensions instead of a mismatched flyer-shaped one (the
  // same aspect-ratio bug class fixed on the apparel front/back box — see printAreas.ts).
  if (subcategorySlug === "postcards") return "postcard";
  if (subcategorySlug === "brochures-flyers") return "flyer";
  if (subcategorySlug === "posters") return "poster";
  // Round 5C Phase 4: the client's price-listed print catalogue's remaining flat single-sheet
  // subcategories -- restaurant menus, business stationery, marketing cards/handouts, invitations,
  // wedding stationery, greeting cards, tickets, certificates. Without this they fell through to
  // the generic "tee" default below (the exact misrouting bug class already fixed for stickers/
  // engraving gifts above). Gated on categorySlug because "stationery" is ALSO a real subcategory
  // of gifts-promo (promotional pens/notebooks), which already has its own correct "accessory"
  // routing via the categorySlug check below -- this must not shadow that.
  if (
    (categorySlug === "business-printing" || categorySlug === "events-invitations") &&
    (subcategorySlug === "restaurant-menus" ||
      subcategorySlug === "stationery" ||
      subcategorySlug === "marketing-cards-handouts" ||
      subcategorySlug === "invitations" ||
      subcategorySlug === "wedding-stationery" ||
      subcategorySlug === "greeting-cards" ||
      subcategorySlug === "tickets" ||
      subcategorySlug === "certificates-awards")
  ) {
    return "sheet";
  }
  // Every drinkware kind shares the "mug" family/print-area — see DrinkwareConfigurator's
  // sides[].type comment for why a wrap print is the same surface shape regardless of vessel.
  if (subcategorySlug === "mugs" || subcategorySlug === "tumblers" || subcategorySlug === "bottles" || subcategorySlug === "glassware") return "mug";
  if (subcategorySlug === "vinyl-banners") return "banner";
  // Yard signs, rigid/foam board signs, window clings & decals — each is physically a single flat
  // print surface at an arbitrary width/height (no fixed aspect ratio), exactly what "banner-face"
  // already models (see squareIcon()'s doc comment in templates.ts on banner-face having no single
  // aspect ratio). Reusing the family means these products inherit the existing banner template
  // library (centered, generous-margin compositions already safe at any aspect) rather than
  // needing a second near-identical print area built from scratch.
  if (subcategorySlug === "outdoor-signs" || subcategorySlug === "indoor-signs" || subcategorySlug === "decals") return "banner";
  // Gifts & promotional products (tote bags, pens, notebooks, keychains, magnets, phone stands) —
  // too physically varied for one dedicated print area; reuses "accessory"'s generic front/back
  // locations, same family aprons/bags/general hats-accessories items already use.
  if (categorySlug === "gifts-promo") return "accessory";
  // Packaging (product boxes, mailer boxes, tissue paper, packaging tape) — same reasoning as
  // gifts-promo: a box panel, a tissue sheet, and a tape strip are too physically different to
  // share one dedicated print area, but all read fine as a simple front/back logo+phrase mark.
  if (categorySlug === "packaging") return "accessory";
  // Stickers & labels — real orderable house products (src/lib/houseProducts/catalogue.ts:
  // die-cut-stickers, kiss-cut-stickers, roll-labels). Without this mapping these fell through to
  // the generic "tee" default below and showed t-shirt templates/graphics in Studio — a real
  // misrouting bug, not just a missing-content gap.
  if (categorySlug === "stickers-labels") return "sticker";
  if (categorySlug === "hats-accessories") return "accessory"; // aprons, bags, general accessories
  // Personalized-engraving house gifts (src/lib/houseProducts/jotoGiftsCatalog.ts: coasters,
  // kitchen towels, plaques, notebooks, ornaments, etc.) — previously unmapped here, which meant
  // any Customize entry point built for them would have silently fallen through to "tee" below and
  // shown a 12x16in t-shirt chest template, the exact misrouting bug class already fixed once for
  // stickers (see the comment above). As physically varied as gifts-promo/packaging, so it reuses
  // the same generic "accessory" front/back locations — see BundleConfigurator.tsx's
  // isSublimationGift/isLaserEngravingGift for which of these products get a Customize/"Start
  // Your Engraving Design" button (Round 4B Phase 6: both sublimation AND engraving slugs now do).
  if (categorySlug === "personalized-engraving") return "accessory";
  // Wall Arts / Canvas Prints (Round 4) — a real orderable house product (wallArtsCatalog.ts), its
  // own family rather than falling through to "tee" below: a photo-fill canvas print has no
  // garment front/back/chest layout at all, and its real size varies per order the same way a
  // banner's does (see "canvas-face" in types.ts/printAreas.ts).
  if (categorySlug === "wall-arts") return "canvas";
  return "tee";
}

const TEE_LOCATIONS: DecorationLocation[] = [
  { id: "front", label: "Front", group: "core", status: "STANDARD", viewType: "PRODUCT_FRONT", usesPlacementPreview: false, requiresManualReview: false },
  { id: "back", label: "Back", group: "core", status: "STANDARD", viewType: "PRODUCT_BACK", usesPlacementPreview: false, requiresManualReview: false },
  { id: "left-chest", label: "Left Chest", group: "core", status: "STANDARD", viewType: "PRODUCT_FRONT_PLACEMENT", usesPlacementPreview: false, requiresManualReview: false },
  { id: "right-chest", label: "Right Chest", group: "core", status: "REVIEW_REQUIRED", viewType: "PRODUCT_FRONT_PLACEMENT", usesPlacementPreview: true, requiresManualReview: true },
  { id: "left-sleeve", label: "Left Sleeve", group: "sleeves", status: "REVIEW_REQUIRED", viewType: "SLEEVE_LEFT_PLACEMENT", usesPlacementPreview: true, requiresManualReview: true },
  { id: "right-sleeve", label: "Right Sleeve", group: "sleeves", status: "REVIEW_REQUIRED", viewType: "SLEEVE_RIGHT_PLACEMENT", usesPlacementPreview: true, requiresManualReview: true },
  { id: "upper-back", label: "Upper Back / Nape", group: "special", status: "REVIEW_REQUIRED", viewType: "PRODUCT_BACK_PLACEMENT", usesPlacementPreview: true, requiresManualReview: true },
  {
    id: "inside-neck",
    label: "Inside Neck Label",
    group: "special",
    status: "REVIEW_REQUIRED",
    viewType: "INNER_NECK_SCHEMATIC",
    usesPlacementPreview: true,
    requiresManualReview: true,
    // Known gap, disclosed rather than guessed around: real eligibility (tear-away label stock,
    // decoration method, Maple's actual capability per garment) isn't in the supplier data this
    // site has, so this can't yet be conditioned per-product the way Section 18 describes — every
    // tee gets REVIEW_REQUIRED rather than a fabricated UNAVAILABLE/STANDARD split. REVIEW_REQUIRED
    // is the honest middle ground: Maple confirms feasibility per order before anything prints.
    productionNotes: "Small tag-style print; confirm label stock and eligibility with Maple.",
  },
  { id: "outside-neck", label: "Outside Neck Label", group: "special", status: "REVIEW_REQUIRED", viewType: "OUTER_NECK_PLACEMENT", usesPlacementPreview: true, requiresManualReview: true },
];

const HOODIE_LOCATIONS: DecorationLocation[] = [
  { id: "front", label: "Front", group: "core", status: "STANDARD", viewType: "PRODUCT_FRONT", usesPlacementPreview: false, requiresManualReview: false },
  { id: "back", label: "Back", group: "core", status: "STANDARD", viewType: "PRODUCT_BACK", usesPlacementPreview: false, requiresManualReview: false },
  { id: "left-chest", label: "Left Chest", group: "core", status: "STANDARD", viewType: "PRODUCT_FRONT_PLACEMENT", usesPlacementPreview: false, requiresManualReview: false },
  { id: "right-chest", label: "Right Chest", group: "core", status: "REVIEW_REQUIRED", viewType: "PRODUCT_FRONT_PLACEMENT", usesPlacementPreview: true, requiresManualReview: true },
  { id: "left-sleeve", label: "Left Sleeve", group: "sleeves", status: "REVIEW_REQUIRED", viewType: "SLEEVE_LEFT_PLACEMENT", usesPlacementPreview: true, requiresManualReview: true },
  { id: "right-sleeve", label: "Right Sleeve", group: "sleeves", status: "REVIEW_REQUIRED", viewType: "SLEEVE_RIGHT_PLACEMENT", usesPlacementPreview: true, requiresManualReview: true },
  { id: "hood", label: "Hood", group: "special", status: "REVIEW_REQUIRED", viewType: "HOOD_PLACEMENT", usesPlacementPreview: true, requiresManualReview: true, productionNotes: "Curved/folded surface — placement and print method confirmed per order." },
  { id: "upper-back", label: "Upper Back", group: "special", status: "REVIEW_REQUIRED", viewType: "PRODUCT_BACK_PLACEMENT", usesPlacementPreview: true, requiresManualReview: true },
  { id: "pocket", label: "Pocket", group: "special", status: "REVIEW_REQUIRED", viewType: "PRODUCT_FRONT_PLACEMENT", usesPlacementPreview: true, requiresManualReview: true, productionNotes: "Only on styles with a kangaroo pocket; confirmed per garment." },
  { id: "inside-neck", label: "Inside Neck Label", group: "special", status: "REVIEW_REQUIRED", viewType: "INNER_NECK_SCHEMATIC", usesPlacementPreview: true, requiresManualReview: true, productionNotes: "Small tag-style print; confirm label stock and eligibility with Maple." },
  { id: "outside-neck", label: "Outside Neck Label", group: "special", status: "REVIEW_REQUIRED", viewType: "OUTER_NECK_PLACEMENT", usesPlacementPreview: true, requiresManualReview: true },
];

// Same geometry as HOODIE_LOCATIONS (every id below already exists in printAreas.ts, shared
// across families -- no new print-area dimensions added here), minus "hood" and "pocket", which
// most jackets physically don't have. See familyFor()'s own comment for why this is a separate
// family rather than jackets continuing to share HOODIE_LOCATIONS directly.
const JACKET_LOCATIONS: DecorationLocation[] = [
  { id: "front", label: "Front", group: "core", status: "STANDARD", viewType: "PRODUCT_FRONT", usesPlacementPreview: false, requiresManualReview: false },
  { id: "back", label: "Back", group: "core", status: "STANDARD", viewType: "PRODUCT_BACK", usesPlacementPreview: false, requiresManualReview: false },
  { id: "left-chest", label: "Left Chest", group: "core", status: "STANDARD", viewType: "PRODUCT_FRONT_PLACEMENT", usesPlacementPreview: false, requiresManualReview: false },
  { id: "right-chest", label: "Right Chest", group: "core", status: "REVIEW_REQUIRED", viewType: "PRODUCT_FRONT_PLACEMENT", usesPlacementPreview: true, requiresManualReview: true },
  { id: "left-sleeve", label: "Left Sleeve", group: "sleeves", status: "REVIEW_REQUIRED", viewType: "SLEEVE_LEFT_PLACEMENT", usesPlacementPreview: true, requiresManualReview: true },
  { id: "right-sleeve", label: "Right Sleeve", group: "sleeves", status: "REVIEW_REQUIRED", viewType: "SLEEVE_RIGHT_PLACEMENT", usesPlacementPreview: true, requiresManualReview: true },
  { id: "upper-back", label: "Upper Back", group: "special", status: "REVIEW_REQUIRED", viewType: "PRODUCT_BACK_PLACEMENT", usesPlacementPreview: true, requiresManualReview: true },
  { id: "inside-neck", label: "Inside Neck Label", group: "special", status: "REVIEW_REQUIRED", viewType: "INNER_NECK_SCHEMATIC", usesPlacementPreview: true, requiresManualReview: true, productionNotes: "Small tag-style print; confirm label stock and eligibility with Maple." },
  { id: "outside-neck", label: "Outside Neck Label", group: "special", status: "REVIEW_REQUIRED", viewType: "OUTER_NECK_PLACEMENT", usesPlacementPreview: true, requiresManualReview: true },
];

// Joggers deliberately do NOT reuse the tee's chest-centered "front" box — see printAreas.ts's
// JOGGERS_FRONT_BOX. Independent left/right leg prints stay REVIEW_REQUIRED until Maple confirms
// dual-leg registration; "front" alone (single centered placement, real garment photo) is the only
// STANDARD location, matching what the site's actual product photography supports.
const JOGGERS_LOCATIONS: DecorationLocation[] = [
  { id: "front", label: "Front", group: "core", status: "STANDARD", viewType: "PRODUCT_FRONT_PLACEMENT", usesPlacementPreview: false, requiresManualReview: false, productionNotes: "Single centered placement on the front leg area." },
  { id: "left-leg", label: "Left Leg", group: "core", status: "REVIEW_REQUIRED", viewType: "PANTS_LEG_PLACEMENT", usesPlacementPreview: true, requiresManualReview: true },
  { id: "right-leg", label: "Right Leg", group: "core", status: "REVIEW_REQUIRED", viewType: "PANTS_LEG_PLACEMENT", usesPlacementPreview: true, requiresManualReview: true },
  { id: "back", label: "Back", group: "core", status: "REVIEW_REQUIRED", viewType: "PRODUCT_BACK", usesPlacementPreview: true, requiresManualReview: true },
];

const HEADWEAR_LOCATIONS: DecorationLocation[] = [
  { id: "front", label: "Front", group: "core", status: "STANDARD", viewType: "PRODUCT_FRONT", usesPlacementPreview: false, requiresManualReview: false },
  { id: "left-side", label: "Left Side", group: "core", status: "REVIEW_REQUIRED", viewType: "PRODUCT_FRONT_PLACEMENT", usesPlacementPreview: true, requiresManualReview: true },
  { id: "right-side", label: "Right Side", group: "core", status: "REVIEW_REQUIRED", viewType: "PRODUCT_FRONT_PLACEMENT", usesPlacementPreview: true, requiresManualReview: true },
  { id: "back", label: "Back", group: "core", status: "REVIEW_REQUIRED", viewType: "PRODUCT_BACK", usesPlacementPreview: true, requiresManualReview: true, productionNotes: "Only on structured/flat-brim styles with a back panel; confirmed per style." },
];

// usesPlacementPreview: true on "front" (not false, unlike every other family's real-photo front
// location) because this family is shared by two very different kinds of product: real supplier
// accessories (hats-accessories aprons/bags) that DO have real colourway photos in mockupImages,
// and house-produced gifts-promo/packaging items (coasters, magnets, tote bags, packaging boxes,
// etc.) that never populate mockupImages at all (every Configurator for them posts `{}` — see
// DrinkwareConfigurator's sibling PromoConfigurator/PackagingConfigurator). backgroundUrlFor's
// `mockupImages[key] ?? (usesPlacementPreview ? GENERIC_PLACEMENT_MOCKUP : null)` means a real
// photo still wins when one exists; this only changes the fallback for products that never had
// one, from a blank canvas with literally nothing behind the print box to the same generic
// "Placement Preview" illustration every other photo-less location already uses.
const ACCESSORY_LOCATIONS: DecorationLocation[] = [
  { id: "front", label: "Front", group: "core", status: "STANDARD", viewType: "PRODUCT_FRONT", usesPlacementPreview: true, requiresManualReview: false },
  { id: "back", label: "Back", group: "core", status: "REVIEW_REQUIRED", viewType: "PRODUCT_BACK", usesPlacementPreview: true, requiresManualReview: true },
];

// Flat print pieces (STUDIO V4 brief) — no garment photography exists or is even applicable, so
// every location here is honestly REVIEW_REQUIRED with usesPlacementPreview true, same as any
// other location this site can't yet show real confirmed production photography for. Respect
// bleed/safe area at the PRINT_AREAS level (printAreas.ts), never reusing apparel print-area
// assumptions (Section "BUSINESS CARD TEMPLATE CATEGORIES": "Do not reuse T-shirt print-area
// assumptions").
// card-front/flyer-front flipped to STANDARD now that a real, orderable house product exists in
// these families (src/lib/houseProducts/catalogue.ts) — the original REVIEW_REQUIRED reason ("no
// live product to test end-to-end yet") is exactly what that feature resolves. -back stays
// REVIEW_REQUIRED, reachable via the "More locations" flow (/api/studio/[id]/locations) when the
// customer chooses double-sided — Maple confirms the back side before production either way.
const BUSINESS_CARD_LOCATIONS: DecorationLocation[] = [
  { id: "card-front", label: "Front", group: "core", status: "STANDARD", viewType: "CARD_FRONT_FLAT", usesPlacementPreview: true, requiresManualReview: false, productionNotes: "Standard 3.5 × 2 in card." },
  { id: "card-back", label: "Back", group: "core", status: "REVIEW_REQUIRED", viewType: "CARD_BACK_FLAT", usesPlacementPreview: true, requiresManualReview: true },
];

const POSTCARD_LOCATIONS: DecorationLocation[] = [
  { id: "postcard-front", label: "Front", group: "core", status: "STANDARD", viewType: "POSTCARD_FRONT_FLAT", usesPlacementPreview: true, requiresManualReview: false, productionNotes: "Standard 6 × 4 in postcard." },
  { id: "postcard-back", label: "Back", group: "core", status: "REVIEW_REQUIRED", viewType: "POSTCARD_BACK_FLAT", usesPlacementPreview: true, requiresManualReview: true },
];

const FLYER_LOCATIONS: DecorationLocation[] = [
  { id: "flyer-front", label: "Front", group: "core", status: "STANDARD", viewType: "FLYER_FRONT_FLAT", usesPlacementPreview: true, requiresManualReview: false, productionNotes: "Standard 8.5 × 11 in flyer." },
  { id: "flyer-back", label: "Back", group: "core", status: "REVIEW_REQUIRED", viewType: "FLYER_BACK_FLAT", usesPlacementPreview: true, requiresManualReview: true },
];

const POSTER_LOCATIONS: DecorationLocation[] = [
  { id: "poster-front", label: "Front", group: "core", status: "REVIEW_REQUIRED", viewType: "POSTER_FLAT", usesPlacementPreview: true, requiresManualReview: true, productionNotes: "Standard 18 × 24 in poster. Bleed/safe area confirmed by Maple before production." },
];

const MUG_LOCATIONS: DecorationLocation[] = [
  { id: "mug-wrap", label: "Wrap", group: "core", status: "REVIEW_REQUIRED", viewType: "MUG_WRAP_FLAT", usesPlacementPreview: true, requiresManualReview: true, productionNotes: "Full sublimation wrap. Exact print-safe curvature confirmed by Maple before production." },
];

// One location only — a banner's real dimensions vary per order (28 offered sizes), so unlike
// every other flat print piece there's no fixed PRINT_AREAS entry to trust; REVIEW_REQUIRED here
// means what it always means (Maple confirms before production), which for a physically produced,
// finished sign is honest regardless of how confident the on-screen proof looks.
const BANNER_LOCATIONS: DecorationLocation[] = [
  { id: "banner-face", label: "Banner", group: "core", status: "REVIEW_REQUIRED", viewType: "BANNER_FLAT", usesPlacementPreview: true, requiresManualReview: true, productionNotes: "Size and material confirmed against the customer's order before production." },
];

// Stickers are a real, already-orderable house product (same STANDARD reasoning as card-front/
// flyer-front above) — one flat face, no photography, own dedicated schematic.
const STICKER_LOCATIONS: DecorationLocation[] = [
  { id: "sticker-face", label: "Sticker", group: "core", status: "STANDARD", viewType: "STICKER_FLAT", usesPlacementPreview: true, requiresManualReview: false, productionNotes: "Shape and size confirmed against the customer's order before production." },
];

// One location only — like a banner, a canvas print's real dimensions vary per order (the
// customer picks the size on the product page before Studio opens), so there's no fixed
// PRINT_AREAS entry to trust. REVIEW_REQUIRED here means what it always means (Maple confirms
// size/depth/frame and image quality before production) — honest regardless of how confident the
// on-screen proof looks, same reasoning as poster/banner/mug above.
const CANVAS_LOCATIONS: DecorationLocation[] = [
  { id: "canvas-face", label: "Photo", group: "core", status: "REVIEW_REQUIRED", viewType: "CANVAS_FLAT", usesPlacementPreview: true, requiresManualReview: true, productionNotes: "Size, depth and frame confirmed against the customer's order before production." },
];

// Round 4 Phase 12 (architecture-only -- see familyFor()'s own comment: unreachable today, every
// engraving product is status: "draft"). Generic, honest productionNotes here deliberately: the
// REAL per-product zone/stroke specifics (e.g. "provisional 30 x 15 mm artwork") live on each
// product's own engravingTemplateMeta and are shown by EngravingConfigurator.tsx directly --
// folding 28 different real specs into one shared family-level string would average away real,
// product-specific data.
const ENGRAVING_LOCATIONS: DecorationLocation[] = [
  { id: "engraving-face", label: "Engraving", group: "core", status: "REVIEW_REQUIRED", viewType: "ENGRAVING_FLAT", usesPlacementPreview: true, requiresManualReview: true, productionNotes: "Exact engraving zone and text legibility confirmed per product before production." },
];

// Round 5C Phase 4 -- generic flat single-sheet family for the price-list subcategories mapped
// above. "Front" is STANDARD (not REVIEW_REQUIRED) for the same reason card-front/flyer-front are:
// a real, orderable house product exists with a verified real size (the product's own catalogue
// printSpecs.size -- see parsePrintSpecsSizeIn below), not a guess. "Back" stays REVIEW_REQUIRED,
// same precedent as every other two-sided flat piece (card-back/postcard-back/flyer-back) -- Maple
// confirms double-sided printing before production either way.
const SHEET_LOCATIONS: DecorationLocation[] = [
  { id: "sheet-front", label: "Front", group: "core", status: "STANDARD", viewType: "SHEET_FRONT_FLAT", usesPlacementPreview: true, requiresManualReview: false, productionNotes: "Size matches this product's published specification." },
  { id: "sheet-back", label: "Back", group: "core", status: "REVIEW_REQUIRED", viewType: "SHEET_BACK_FLAT", usesPlacementPreview: true, requiresManualReview: true },
];

/** Parses the price-list catalogue's own `printSpecs.size` strings (e.g. `3.5" × 2"`, always
 *  `{width}" × {height}"` -- see src/lib/houseProducts/printCatalogue.ts, every entry uses this
 *  exact format) into real inches. Returns null rather than guessing when a string doesn't match
 *  -- callers must fall back to a clearly-labeled generic size rather than fabricate one. */
export function parsePrintSpecsSizeIn(size: string | undefined): { widthIn: number; heightIn: number } | null {
  if (!size) return null;
  const match = size.match(/^([\d.]+)["\u2033]?\s*[×x]\s*([\d.]+)["\u2033]?$/u);
  if (!match) return null;
  const widthIn = Number(match[1]);
  const heightIn = Number(match[2]);
  if (!Number.isFinite(widthIn) || !Number.isFinite(heightIn) || widthIn <= 0 || heightIn <= 0) return null;
  return { widthIn, heightIn };
}

const PROFILES: Record<ProductFamily, DecorationLocation[]> = {
  tee: TEE_LOCATIONS,
  hoodie: HOODIE_LOCATIONS,
  jacket: JACKET_LOCATIONS,
  joggers: JOGGERS_LOCATIONS,
  headwear: HEADWEAR_LOCATIONS,
  accessory: ACCESSORY_LOCATIONS,
  "business-card": BUSINESS_CARD_LOCATIONS,
  postcard: POSTCARD_LOCATIONS,
  flyer: FLYER_LOCATIONS,
  poster: POSTER_LOCATIONS,
  mug: MUG_LOCATIONS,
  banner: BANNER_LOCATIONS,
  sticker: STICKER_LOCATIONS,
  canvas: CANVAS_LOCATIONS,
  engraving: ENGRAVING_LOCATIONS,
  sheet: SHEET_LOCATIONS,
};

/** hasBackPhoto lets a specific product drop "back" from STANDARD even where the family default
 *  allows it (matches the pre-existing ProductCustomizer.tsx behaviour: some colourways/products
 *  only have a front photo). A dropped STANDARD "back" does not reappear as REVIEW_REQUIRED — if
 *  there's genuinely no back photo at all, offering a preview of it would still be a placement
 *  nobody can see mocked up. */
export function decorationProfileFor(
  categorySlug: string,
  subcategorySlug: string,
  hasBackPhoto: boolean,
  productSlug?: string,
): ProductDecorationProfile {
  const family = familyFor(categorySlug, subcategorySlug, productSlug);
  const base = PROFILES[family];
  const locations = hasBackPhoto
    ? base
    : base.filter((loc) => loc.id !== "back" || loc.status !== "STANDARD");
  return { family, locations };
}

export function standardLocationsFor(categorySlug: string, subcategorySlug: string, hasBackPhoto: boolean, productSlug?: string): DesignSideType[] {
  return decorationProfileFor(categorySlug, subcategorySlug, hasBackPhoto, productSlug)
    .locations.filter((l) => l.status === "STANDARD")
    .map((l) => l.id);
}
