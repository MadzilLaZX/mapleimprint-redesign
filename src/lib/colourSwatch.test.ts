import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveSwatchColour } from "./colourSwatch.ts";

test("resolveSwatchColour: matches common single-word colour names", () => {
  assert.equal(resolveSwatchColour("Black"), "#1a1a1a");
  assert.equal(resolveSwatchColour("White"), "#f5f5f5");
  assert.equal(resolveSwatchColour("Navy"), "#1b2a4a");
});

test("resolveSwatchColour: matches a keyword inside a compound supplier colour name", () => {
  assert.equal(resolveSwatchColour("Heather Grey"), "#8a8a8a");
  assert.equal(resolveSwatchColour("Vintage Navy Frost"), "#1b2a4a");
});

test("resolveSwatchColour: returns null for an ambiguous/unrecognized name, never a guess", () => {
  assert.equal(resolveSwatchColour("Dusty Rose Heather Blend"), null);
  assert.equal(resolveSwatchColour("ZZZ-Custom-99"), null);
});
