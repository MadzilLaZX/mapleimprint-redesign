import { test } from "node:test";
import assert from "node:assert/strict";
import { studioModeFor } from "./studioModes.ts";
import { decorationProfileFor } from "./productDecorationProfile.ts";
import { GENERIC_PLACEMENT_MOCKUP } from "./printAreas.ts";

function locationFor(categorySlug: string, subcategorySlug: string, id: string, hasBackPhoto = false, productSlug?: string) {
  const loc = decorationProfileFor(categorySlug, subcategorySlug, hasBackPhoto, productSlug).locations.find((l) => l.id === id);
  assert.ok(loc, `expected a "${id}" location for ${categorySlug}/${subcategorySlug}`);
  return loc!;
}

const REAL_PHOTO_URL = "https://cdn.ssactivewear.com/example-front.jpg";

test("a real-photo location (tee front) is Mode A regardless of whether a photo URL happens to be null", () => {
  const front = locationFor("t-shirts", "t-shirts", "front");
  assert.equal(studioModeFor(front, null), "A");
  assert.equal(studioModeFor(front, REAL_PHOTO_URL), "A");
});

test("a photo-kind location (right-chest) is Mode A whenever a real photo is actually on screen for it", () => {
  const rightChest = locationFor("t-shirts", "t-shirts", "right-chest");
  assert.equal(studioModeFor(rightChest, REAL_PHOTO_URL), "A");
});

test("a photo-kind location (right-chest) with no real photo falls to Mode C (generic silhouette, no dedicated schematic)", () => {
  const rightChest = locationFor("t-shirts", "t-shirts", "right-chest");
  assert.equal(studioModeFor(rightChest, GENERIC_PLACEMENT_MOCKUP), "C");
  assert.equal(studioModeFor(rightChest, null), "C");
});

test("a dedicated verified-shape schematic location (business card front) is Mode B even though its own data: URI is non-null", () => {
  const cardFront = locationFor("business-cards", "business-cards", "card-front");
  const url = `data:image/svg+xml,irrelevant-schematic-placeholder`;
  assert.equal(studioModeFor(cardFront, url), "B");
});

test("a sleeve, with its own flattened schematic, is Mode B -- an 'irregular verified outline', not a blank workspace -- NOT Mode A just because its schematic data: URI is non-null", () => {
  const leftSleeve = locationFor("t-shirts", "t-shirts", "left-sleeve");
  const url = `data:image/svg+xml,irrelevant-schematic-placeholder`;
  assert.equal(studioModeFor(leftSleeve, url), "B");
});

test("a canvas print's single flat face (dedicated schematic) is Mode B", () => {
  const canvasFace = locationFor("wall-arts", "canvas-prints", "canvas-face");
  const url = `data:image/svg+xml,irrelevant-schematic-placeholder`;
  assert.equal(studioModeFor(canvasFace, url), "B");
});

test("a location with no real photo and no dedicated schematic (upper-back -- generic silhouette fallback) is Mode C", () => {
  const upperBack = locationFor("t-shirts", "t-shirts", "upper-back");
  assert.equal(studioModeFor(upperBack, GENERIC_PLACEMENT_MOCKUP), "C");
});

test("accessory-family front with no photo at all (house-produced gifts never populate mockupImages) is Mode C", () => {
  const front = locationFor("gifts-promo", "tote-bags", "front");
  assert.equal(studioModeFor(front, GENERIC_PLACEMENT_MOCKUP), "C");
});
