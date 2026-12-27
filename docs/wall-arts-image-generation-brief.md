# Wall Arts / Canvas Prints — image-generation brief

**Purpose**: Wall Arts (`custom-canvas-prints`) currently ships with zero real product
photography (`wallArtsCatalog.ts`'s `images: []` is deliberately empty — see that file's own
header comment — rather than borrowing an unrelated stock photo or fabricating a "real" photo).
This brief specifies exactly what to generate with an external image tool (e.g. ChatGPT/DALL·E)
for the photorealistic assets that this codebase cannot produce programmatically (unlike the
Studio 3D preview, collage templates, and safe-area guides, which were built as real interactive
features this round — see `docs/round4b-acceptance-requirements.md` Phase 4).

**Standing constraints that apply to every image below** (per the owner's own authorization this
round): these must be honest, generic illustrative product visualizations — never presented as a
photograph of an actual completed customer order, never implying confirmed pricing or production
specs beyond what `wallArtsCatalog.ts` already discloses (sizes: 8"x8" to 24"x36"; depths: 0.75"
Slim / 1.5" Gallery; frames: Unframed, Black, White, Natural Wood). No real, identifiable person's
photo as the "customer's photo" subject — use a generic, clearly non-identifiable scene (landscape,
pet, florals, abstract) so no image implies a real customer's actual submitted photo. No price
tags, no specific numbers, no supplier branding, no watermarks baked into the image.

Every asset below should be generated at roughly 3x its CSS display size (these are responsive
`next/image` components that get downsized, never upsized), then exported as `.webp` (this
repo's convention — see `subcategoryImage.ts`'s `PHOTO_EXTENSIONS`, `.jpg` only when `.webp`
isn't smaller) and dropped at the exact path listed, which doesn't exist yet (confirmed via `ls`).

---

## 1. Category hero banner

- **Filename / integration path**: `public/images/products/wall-arts.jpg` (referenced as
  `cover: "/images/products/wall-arts.jpg"` in `src/lib/constants.ts`'s `wall-arts` entry — this
  constant already points here, the file just doesn't exist yet).
- **Placement**: Full-width banner at the top of `/products/wall-arts`
  (`src/app/(site)/products/[category]/page.tsx`), wrapped in a rounded-28px card, links to
  `/shop?category=wall-arts`. Renders with `object-cover`, a `group-hover:scale-[1.03]` zoom, and
  `priority` (above-the-fold, loads immediately).
- **Dimensions / aspect ratio**: 21:9. Generate at 2520×1080px (3x the common ~840px display
  width at that ratio).
- **Composition**: A single large canvas print, gallery-wrapped on a real wooden stretcher frame
  (visible depth at the edge), hanging on a plain interior wall, shot straight-on to slightly
  low-angle so the canvas reads as the clear hero subject with generous wall negative space around
  it for text/UI elements that may overlay in future (keep the center-third and left-third
  relatively uncluttered).
- **Lighting**: Soft, warm natural light from an off-frame window at a 3/4 angle — gentle falloff
  across the wall, a soft highlight on the canvas surface, no harsh shadows or visible light
  fixtures.
- **Camera angle**: Eye-level, straight-on to the wall, slight wide-angle feel (~35mm equivalent)
  to suggest a real living space rather than a studio product shot.
- **Product appearance**: A 16"x20" portrait canvas, 1.5" Gallery Depth, Natural Wood Frame — the
  real disclosed candidate options, never invented specs. The printed image on the canvas itself
  should be a generic, warm landscape or botanical photo (not a person).
- **Background**: A softly lit, neutral modern living-room wall — warm off-white or light sage,
  minimal furniture at the very edge of frame (a chair arm or shelf corner is fine), nothing that
  competes with the canvas.
- **Visual style**: Photoreal, warm and editorial — similar register to Maple Imprint's existing
  category cover photography (`/images/products/drinkware.jpg`, `/images/products/gifts-promo.jpg`
  etc.), not a sterile white-box product render.

---

## 2. Subcategory tile image

- **Filename / integration path**: `public/images/products/subcategories/wall-arts/canvas-prints.webp`
  (resolved by `resolveSubcategoryImage("wall-arts", "canvas-prints")` in `src/lib/subcategoryImage.ts`
  — that function already checks this exact path/extension; the directory doesn't exist yet).
- **Placement**: Subcategory grid tile on the same `/products/wall-arts` page, below the hero —
  a rounded-2xl card with a bottom-anchored dark gradient overlay and a white caption ("Canvas
  Prints", product count).
- **Dimensions / aspect ratio**: 4:5 portrait. Generate at 1200×1500px.
- **Composition**: A closer, more intimate crop than the hero — one or two canvas prints (a small
  multi-panel pair is fine, since this product supports multi-photo collage layouts) centered in
  frame, with enough plain area in the **bottom third** for the dark gradient/caption to sit over
  without fighting busy detail.
- **Lighting**: Same soft, warm natural-light register as the hero, for visual consistency across
  the page.
- **Camera angle**: Slightly closer and more frontal than the hero — this tile's job is "what is
  this product," not "set a scene."
- **Product appearance**: One 8"x8" or 12"x12" square canvas (Unframed or Black Frame), printed
  with a different generic photo than the hero (e.g. a pet or still-life) so the two images don't
  feel duplicated if seen together.
- **Background**: Same neutral wall family as the hero, or a plain light studio background if a
  tighter product-focused crop reads better — either is fine since the gradient overlay will mute
  the background regardless.
- **Visual style**: Same photoreal, warm register as #1.
- **Fallback if budget-constrained**: A center-cropped 4:5 detail from asset #1 is an acceptable
  substitute — `resolveSubcategoryImage` only needs *a* file at this path, not a wholly distinct
  photoshoot — but a dedicated image is preferred for variety.

---

## 3. Product page gallery — `custom-canvas-prints`

Six images make up the product gallery referenced by `wallArtsCatalog.ts`'s currently-empty
`images: []` array (each needs a distinct `imageType` string so `ProductGallery.tsx` can show them
as separate thumbnails). Main gallery view is 4:5 (`aspect-[4/5]`); thumbnails crop to square — so
every image needs enough headroom to crop-center into a square without losing the subject.

Generate each at **1600×2000px** (4:5, 3x the common ~530px gallery width) unless noted.

Shared across all six: same generic, warm-toned landscape/botanical photo printed on the canvas
(for visual continuity across the gallery, as if it's one real product being shown from different
angles/configurations) — never a real identifiable person.

| # | `imageType` | Filename (suggested, under `public/images/products/subcategories/wall-arts/`) | Composition | Camera angle |
|---|---|---|---|---|
| 1 | `front` | `canvas-prints-front.webp` | Straight-on studio shot, canvas alone on a plain light-grey or off-white seamless background, 1.5" Gallery Depth, Natural Wood Frame, fills ~70% of frame height, centered. | Dead-on, eye-level, no perspective distortion — the "catalog" shot. |
| 2 | `angled` | `canvas-prints-angled.webp` | Same canvas and background as #1, rotated ~30° so the gallery-wrap edge and frame depth are clearly visible along the right side. | Slightly elevated (~15° above eye-level), 3/4 angle. |
| 3 | `framed` | `canvas-prints-framed.webp` | Tight close-up crop on one corner of the canvas showing the frame-to-canvas transition in detail (Black Frame this time, to show a second real frame option) — sharp focus on the frame molding texture and the printed image's edge. | Close macro-style angle, ~45°, shallow depth of field (frame corner sharp, rest softly out of focus). |
| 4 | `edge-wrap` | `canvas-prints-edge-wrap.webp` | Side-on close-up of an **Unframed** gallery-wrapped canvas, showing the image wrapping around the 0.75" Slim Depth stretcher edge (the "no visible staples, clean wrap" detail customers care about). | Profile/side angle, ~90° to the canvas face, macro distance. |
| 5 | `room` | `canvas-prints-room.webp` | Same scene style as the category hero (#1 above) but a different room — e.g. a hallway or bedroom wall — single 16"x20" portrait canvas, White Frame this time, hung at realistic eye-height with a small amount of furniture in frame for scale (console table or bed headboard edge). | Eye-level, straight-on to the wall, ~35mm equivalent — a genuine "how it looks in a home" shot. |
| 6 | `collage` | `canvas-prints-collage.webp` | Three canvases in Maple Studio's real "three-up" collage layout (matches `templates.ts`'s `CANVAS_COLLAGE_TEMPLATES` grid proportions — roughly one larger central panel flanked by two smaller ones, evenly spaced on the wall with consistent gaps), all Unframed, all the **same** generic photo family (e.g. three different crops/moments of the same landscape) so it reads as one coherent multi-panel piece. | Eye-level, straight-on, pulled back enough to show all three panels with wall margin on both sides. |

---

## Verification checklist once assets are produced

1. Drop files at the exact paths above — `ls` confirms the directories don't exist yet, so create
   `public/images/products/subcategories/wall-arts/` fresh.
2. Update `src/lib/houseProducts/wallArtsCatalog.ts`'s `images: []` to the six gallery entries
   (`{ url, colourName: null, imageType }`), matching the table above.
3. Run the dev server and visually confirm: category page hero (`/products/wall-arts`), the
   subcategory tile, and the product page gallery/thumbnails (`/products/wall-arts/canvas-prints/custom-canvas-prints`)
   all render the new images with no broken-image fallback (`ProductImage`'s "Image coming soon"
   state should no longer appear for this product).
4. Re-run `e2e/wallArtsQuoteOnlyPresentation.spec.ts` (already covers this product's page) to
   confirm nothing about the quote-only copy/behavior regressed from the image change alone.
5. Cross off the corresponding rows in `docs/round4b-acceptance-requirements.md` Phase 4 ("Wall
   Arts category hero image/visualization", "Canvas product primary presentation") and
   `docs/reports/missing-product-photography.xlsx`'s Custom Canvas Prints row once live.
