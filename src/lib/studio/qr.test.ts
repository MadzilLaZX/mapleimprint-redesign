import { test } from "node:test";
import assert from "node:assert/strict";
import { stripNonColumnFields } from "./qr.ts";

test("stripNonColumnFields: removes every qr* key, even when the caller (incorrectly) re-added one", () => {
  const polluted = {
    id: "obj-1",
    type: "image",
    assetUrl: "https://cdn.example/a.png",
    content: null,
    qrLogoUrl: null,
    qrDestination: "https://mapleimprint.ca",
    qrAssetId: "abc",
  };
  const clean = stripNonColumnFields(polluted);
  assert.equal("qrLogoUrl" in clean, false);
  assert.equal("qrDestination" in clean, false);
  assert.equal("qrAssetId" in clean, false);
  assert.equal(clean.id, "obj-1");
  assert.equal(clean.assetUrl, "https://cdn.example/a.png");
});

test("stripNonColumnFields: THE CONFIRMED PRODUCTION BUG -- an object with no qr* keys at all must never gain one", () => {
  // This is exactly the shape qrObjectToWire() already produces: a plain object/text/shape
  // object has no qr* keys whatsoever. The PATCH route used to unconditionally re-add
  // `qrLogoUrl: normalizeToStableStorageUrl(o.qrLogoUrl, ...)` to every object regardless, which
  // put an unrecognized column in the insert payload and made Supabase reject the entire insert
  // (PGRST204 "Could not find the 'qrLogoUrl' column of 'DesignObject' in the schema cache") --
  // confirmed in Production logs, 40 occurrences across 2 users on commit 3358372. This test
  // guards the fix: the object this function returns must never carry a qr* key for insertion,
  // no matter what shape it started as.
  const plainTextObject = { id: "obj-2", type: "text", content: "Hello" };
  const result = stripNonColumnFields(plainTextObject);
  assert.deepEqual(Object.keys(result).sort(), ["content", "id", "type"]);
});
