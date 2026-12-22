import { test } from "node:test";
import assert from "node:assert/strict";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { renderDesignForExport } from "./renderDesignForExport.ts";
import type { DesignObjectRecord } from "./types.ts";

/**
 * FIXTURE-BASED VERIFICATION (Phase 3, 2026-12-23 directive): "exported mockup contains the
 * intended composition" is checked here by actually decoding the real PNG bytes
 * renderDesignForExport() produces and inspecting real pixel values -- not by asserting the
 * function merely resolved without throwing. This is the SAME function the real
 * POST /api/studio/[id]/export route and order-fulfillment pipeline call (exportDesign.ts ->
 * triggerDesignExport() -> renderDesignForExport(), confirmed by reading that call chain) -- no
 * fixture/mock stands in for it.
 *
 * Important architectural fact this file also confirms directly: production export NEVER
 * composites the garment reference photo at all -- it's a transparent, print-ready asset
 * containing only the customer's own artwork (renderDesignForExport.ts's own header: "production
 * files are print-ready transparent assets, never a solid-fill mockup backing"). The "mockup"
 * (garment + artwork together) a customer sees in Studio/Review/Preview is a SEPARATE, purely
 * visual composite (CanvasStage.tsx's MockupImageLayer sits behind the transparent Konva stage,
 * confirmed never sharing a pixel buffer) -- this is why "exported mockup contains the intended
 * composition" is validated here as "the artwork is correctly, precisely rendered," not as "the
 * garment photo appears in the export," which the real architecture deliberately never does.
 */

const BOX_W_IN = 4;
const BOX_H_IN = 4;
const DPI = 50; // -> 200x200px canvas, small enough for a fast test, large enough for real pixel assertions

// A real, tiny, solid-blue 4x4 PNG, embedded as a data: URI -- loadImage() (the same call
// renderDesignForExport.ts's image branch makes) supports data URIs directly, so this exercises
// the real image-loading code path without any network dependency.
const BLUE_4X4_PNG = (() => {
  const c = createCanvas(4, 4);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#0000FF";
  ctx.fillRect(0, 0, 4, 4);
  return `data:image/png;base64,${c.toBuffer("image/png").toString("base64")}`;
})();

function baseObject(overrides: Partial<DesignObjectRecord>): DesignObjectRecord {
  return {
    id: "test-obj",
    type: "shape",
    assetUrl: null,
    assetId: null,
    content: null,
    fontFamily: null,
    fontSize: null,
    fill: null,
    normalizedX: 0,
    normalizedY: 0,
    normalizedWidth: 1,
    normalizedHeight: 1,
    rotation: 0,
    opacity: 1,
    zIndex: 0,
    name: null,
    hidden: false,
    bold: false,
    italic: false,
    align: null,
    letterSpacing: null,
    lineHeight: null,
    curve: null,
    shapeKind: null,
    strokeColor: null,
    strokeWidth: null,
    flipX: false,
    flipY: false,
    cropX: null,
    cropY: null,
    cropWidth: null,
    cropHeight: null,
    qrDestination: null,
    qrErrorCorrection: null,
    qrForegroundColor: null,
    qrBackgroundColor: null,
    qrDotStyle: null,
    qrCornerStyle: null,
    qrLogoUrl: null,
    qrStylePreset: null,
    qrFrameStyle: null,
    qrLabelText: null,
    qrValidated: null,
    qrAssetId: null,
    ...overrides,
  };
}

/** Decodes a rendered PNG buffer back into real RGBA pixel data via the exact round-trip
 *  @napi-rs/canvas itself supports (loadImage -> drawImage -> getImageData) -- confirmed directly
 *  against this project's actual canvas library before relying on it here. */
async function decodePixels(buffer: Buffer, width: number, height: number) {
  const img = await loadImage(buffer);
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, width, height).data;
}

function pixelAt(data: Uint8ClampedArray, width: number, x: number, y: number): [number, number, number, number] {
  const i = (y * width + x) * 4;
  return [data[i], data[i + 1], data[i + 2], data[i + 3]];
}

test("renderDesignForExport: transparent background -- a corner with no object over it is genuinely alpha=0, never a solid fill", async () => {
  const objects = [baseObject({ type: "shape", shapeKind: "circle", fill: "#FF0000", normalizedX: 0.25, normalizedY: 0.25, normalizedWidth: 0.5, normalizedHeight: 0.5 })];
  const buffer = await renderDesignForExport(objects, BOX_W_IN, BOX_H_IN, DPI, { transparent: true });
  const data = await decodePixels(buffer, 200, 200);
  const [, , , alpha] = pixelAt(data, 200, 2, 2);
  assert.equal(alpha, 0, "a corner outside every object must be genuinely transparent, not a solid mockup backing");
});

test("renderDesignForExport: a shape renders its real fill colour at its real normalized position, not just 'something' somewhere", async () => {
  // Centered 50%x50% red circle on a 200x200 canvas -> its center (100,100) must be solid red;
  // a point clearly outside the circle (but still inside its bounding box corner, (55,55)) must
  // still be transparent, proving the shape path itself (not just a filled rectangle) was drawn.
  const objects = [baseObject({ type: "shape", shapeKind: "circle", fill: "#FF0000", normalizedX: 0.25, normalizedY: 0.25, normalizedWidth: 0.5, normalizedHeight: 0.5 })];
  const buffer = await renderDesignForExport(objects, BOX_W_IN, BOX_H_IN, DPI, { transparent: true });
  const data = await decodePixels(buffer, 200, 200);
  assert.deepEqual(pixelAt(data, 200, 100, 100), [255, 0, 0, 255], "the circle's own center must be solid red");
  const [, , , cornerAlpha] = pixelAt(data, 200, 55, 55);
  assert.equal(cornerAlpha, 0, "the bounding box's own corner (outside the circle's curve) must stay transparent -- confirms the real circle path rendered, not a square placeholder");
});

test("renderDesignForExport: an image object draws the REAL asset bytes at the REAL normalized position (not a placeholder, not the wrong spot)", async () => {
  const objects = [baseObject({ type: "image", assetUrl: BLUE_4X4_PNG, normalizedX: 0.1, normalizedY: 0.1, normalizedWidth: 0.3, normalizedHeight: 0.3 })];
  const buffer = await renderDesignForExport(objects, BOX_W_IN, BOX_H_IN, DPI, { transparent: true });
  const data = await decodePixels(buffer, 200, 200);
  // Image box is [20,20]..[80,80] in pixel space (0.1*200 to 0.4*200) -- its center must show the
  // real uploaded asset's own colour, genuinely decoded from the exported file, not asserted from
  // the input alone.
  assert.deepEqual(pixelAt(data, 200, 50, 50), [0, 0, 255, 255], "the image's own center must show its real blue pixel data");
  const [, , , outsideAlpha] = pixelAt(data, 200, 150, 150);
  assert.equal(outsideAlpha, 0, "well outside the image's placed position must stay transparent -- confirms real positioning, not a full-canvas stretch");
});

test("renderDesignForExport: a text object actually draws visible glyph pixels inside its own box, and nothing outside it", async () => {
  const objects = [baseObject({ type: "text", content: "HELLO", fill: "#00FF00", fontSize: 64, align: "center", normalizedX: 0.1, normalizedY: 0.35, normalizedWidth: 0.8, normalizedHeight: 0.3 })];
  const buffer = await renderDesignForExport(objects, BOX_W_IN, BOX_H_IN, DPI, { transparent: true });
  const data = await decodePixels(buffer, 200, 200);

  // Scan the text's own bounding box (20,70)..(180,130) for at least one real, non-transparent
  // glyph pixel -- proves actual text was rasterized, not an empty/invisible draw call.
  let foundGlyphPixel = false;
  for (let y = 70; y < 130 && !foundGlyphPixel; y++) {
    for (let x = 20; x < 180; x++) {
      if (pixelAt(data, 200, x, y)[3] > 0) {
        foundGlyphPixel = true;
        break;
      }
    }
  }
  assert.ok(foundGlyphPixel, "expected at least one real rendered glyph pixel inside the text object's own box");

  // Far outside the text's box entirely -- must stay transparent.
  const [, , , farAlpha] = pixelAt(data, 200, 190, 10);
  assert.equal(farAlpha, 0, "pixels well outside the text's own box must stay transparent");
});

test("renderDesignForExport: a hidden object is genuinely skipped -- its would-be position stays transparent, not just visually toggled off elsewhere", async () => {
  const objects = [baseObject({ type: "shape", shapeKind: "circle", fill: "#FF0000", normalizedX: 0.25, normalizedY: 0.25, normalizedWidth: 0.5, normalizedHeight: 0.5, hidden: true })];
  const buffer = await renderDesignForExport(objects, BOX_W_IN, BOX_H_IN, DPI, { transparent: true });
  const data = await decodePixels(buffer, 200, 200);
  const [, , , alpha] = pixelAt(data, 200, 100, 100);
  assert.equal(alpha, 0, "a hidden object must never appear in the actual exported bytes, even at its own center");
});

test("renderDesignForExport: multiple objects composite in array order -- the later (topmost) object's colour wins where they overlap", async () => {
  const objects = [
    baseObject({ id: "back", type: "shape", shapeKind: "rounded-rectangle", fill: "#FF0000", normalizedX: 0.1, normalizedY: 0.1, normalizedWidth: 0.6, normalizedHeight: 0.6 }),
    baseObject({ id: "front", type: "shape", shapeKind: "rounded-rectangle", fill: "#00FF00", normalizedX: 0.3, normalizedY: 0.3, normalizedWidth: 0.6, normalizedHeight: 0.6 }),
  ];
  const buffer = await renderDesignForExport(objects, BOX_W_IN, BOX_H_IN, DPI, { transparent: true });
  const data = await decodePixels(buffer, 200, 200);
  // (140,140) is inside the overlap region of both rectangles -- array order (back, then front)
  // must mean the green ("front") one paints over the red one here, matching the editor's own
  // "last in array = topmost" convention (DesignObjectRecord.zIndex's own doc comment).
  assert.deepEqual(pixelAt(data, 200, 140, 140), [0, 255, 0, 255], "the later object in the array must render on top where they overlap");
  // (50,50) is inside ONLY the back rectangle -- must still show red, proving the back object
  // wasn't simply skipped/overwritten wholesale.
  assert.deepEqual(pixelAt(data, 200, 50, 50), [255, 0, 0, 255], "the earlier object must still be visible outside the overlap region");
});

test("renderDesignForExport: transparent:false fills the real requested background colour first (non-production preview path)", async () => {
  const objects = [baseObject({ type: "shape", shapeKind: "circle", fill: "#FF0000", normalizedX: 0.25, normalizedY: 0.25, normalizedWidth: 0.5, normalizedHeight: 0.5 })];
  const buffer = await renderDesignForExport(objects, BOX_W_IN, BOX_H_IN, DPI, { transparent: false, background: "#FFFF00" });
  const data = await decodePixels(buffer, 200, 200);
  assert.deepEqual(pixelAt(data, 200, 2, 2), [255, 255, 0, 255], "a corner outside every object must show the real requested background colour when transparent:false");
});
