import { test } from "node:test";
import assert from "node:assert/strict";
import { refitNormalizedBoundsForBoxResize } from "./printAreas";

// Round 5 Phase 4: a customer who already placed a photo must be able to pick a different canvas
// size/orientation afterward without the photo silently stretching. These tests pin down the
// exact non-destructive contract: the object's real PHYSICAL size (and therefore its own aspect
// ratio) is preserved exactly whenever it still fits, and only ever shrinks -- uniformly, never
// along one axis only -- when the new box is too small for it.

test("refitNormalizedBoundsForBoxResize: orientation swap (object already fits) preserves exact physical pixel size", () => {
  const oldBox = { width: 400, height: 500 }; // 16x20 portrait
  const newBox = { width: 500, height: 400 }; // 20x16 landscape (swapped)
  const bounds = { normalizedWidth: 0.5, normalizedHeight: 0.4, normalizedX: 0.25, normalizedY: 0.3 };
  const oldPxW = bounds.normalizedWidth * oldBox.width;
  const oldPxH = bounds.normalizedHeight * oldBox.height;

  const result = refitNormalizedBoundsForBoxResize(bounds, oldBox, newBox);
  const newPxW = result.normalizedWidth * newBox.width;
  const newPxH = result.normalizedHeight * newBox.height;

  assert.equal(newPxW, oldPxW, "physical width must be unchanged when it still fits");
  assert.equal(newPxH, oldPxH, "physical height must be unchanged when it still fits");
});

test("refitNormalizedBoundsForBoxResize: re-centers after a resize", () => {
  const oldBox = { width: 400, height: 500 };
  const newBox = { width: 500, height: 400 };
  const bounds = { normalizedWidth: 0.5, normalizedHeight: 0.4, normalizedX: 0.1, normalizedY: 0.6 };
  const result = refitNormalizedBoundsForBoxResize(bounds, oldBox, newBox);
  assert.equal(result.normalizedX, (1 - result.normalizedWidth) / 2);
  assert.equal(result.normalizedY, (1 - result.normalizedHeight) / 2);
});

test("refitNormalizedBoundsForBoxResize: shrinks uniformly (never distorts aspect ratio) when the new box is too small", () => {
  const oldBox = { width: 800, height: 1000 };
  const newBox = { width: 400, height: 1000 }; // much narrower, same height
  const bounds = { normalizedWidth: 0.9, normalizedHeight: 0.9, normalizedX: 0.05, normalizedY: 0.05 };
  const oldPxW = bounds.normalizedWidth * oldBox.width;
  const oldPxH = bounds.normalizedHeight * oldBox.height;
  const oldAspect = oldPxW / oldPxH;

  const result = refitNormalizedBoundsForBoxResize(bounds, oldBox, newBox);
  const newPxW = result.normalizedWidth * newBox.width;
  const newPxH = result.normalizedHeight * newBox.height;
  const newAspect = newPxW / newPxH;

  assert.ok(newPxW <= newBox.width + 1e-9, "must fit within the new box width");
  assert.ok(newPxH <= newBox.height + 1e-9, "must fit within the new box height");
  assert.ok(Math.abs(newAspect - oldAspect) < 1e-9, "aspect ratio must be preserved exactly -- never stretched");
  assert.ok(newPxW < oldPxW && newPxH < oldPxH, "must actually shrink, not just clamp one axis");
});

test("refitNormalizedBoundsForBoxResize: never grows an object just because the new box is larger", () => {
  const oldBox = { width: 400, height: 500 };
  const newBox = { width: 4000, height: 5000 }; // a huge new box
  const bounds = { normalizedWidth: 0.5, normalizedHeight: 0.4, normalizedX: 0.25, normalizedY: 0.3 };
  const oldPxW = bounds.normalizedWidth * oldBox.width;
  const oldPxH = bounds.normalizedHeight * oldBox.height;

  const result = refitNormalizedBoundsForBoxResize(bounds, oldBox, newBox);
  const newPxW = result.normalizedWidth * newBox.width;
  const newPxH = result.normalizedHeight * newBox.height;

  assert.equal(newPxW, oldPxW);
  assert.equal(newPxH, oldPxH);
});
