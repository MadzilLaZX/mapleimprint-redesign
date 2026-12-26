import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCanvasFrameAndDepth } from "./canvasFrameDepth";

test("parseCanvasFrameAndDepth: real combined label (size · depth · frame) parses both fields", () => {
  const result = parseCanvasFrameAndDepth(`16"x20" Portrait · 1.5" Gallery Depth · Black Frame`);
  assert.equal(result.frameColor, "#171412");
  assert.equal(result.depthIn, 1.5);
});

test("parseCanvasFrameAndDepth: the other two real frame finishes map to their own real colours", () => {
  assert.equal(parseCanvasFrameAndDepth(`12"x12" · 0.75" Slim Depth · White Frame`).frameColor, "#F5F2EA");
  assert.equal(parseCanvasFrameAndDepth(`12"x12" · 0.75" Slim Depth · Natural Wood Frame`).frameColor, "#B98350");
});

test("parseCanvasFrameAndDepth: 'Unframed' maps to null -- no frame mesh at all, never a fabricated colour", () => {
  const result = parseCanvasFrameAndDepth(`24"x36" · 0.75" Slim Depth · Unframed`);
  assert.equal(result.frameColor, null);
  assert.equal(result.depthIn, 0.75);
});

test("parseCanvasFrameAndDepth: null/undefined/empty/unrecognized input never throws, returns nulls", () => {
  assert.deepEqual(parseCanvasFrameAndDepth(null), { frameColor: null, depthIn: null });
  assert.deepEqual(parseCanvasFrameAndDepth(undefined), { frameColor: null, depthIn: null });
  assert.deepEqual(parseCanvasFrameAndDepth(""), { frameColor: null, depthIn: null });
  assert.deepEqual(parseCanvasFrameAndDepth("Royal Blue"), { frameColor: null, depthIn: null });
});
