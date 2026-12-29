// Round 5C Phase 7 -- "verify no silent cross-design file overwrites." saveUpload.ts is the one
// shared path every upload (Studio canvas images, quote-flow file attachments) goes through; this
// is the first dedicated regression coverage for it. Exercises the REAL saveUpload() function
// (not a reimplementation) with Supabase and Drive swapped for fakes via node:test's module
// mocking -- same established pattern as route.test.ts/buildZipArchive.test.ts in this codebase.
import { test, mock } from "node:test";
import assert from "node:assert/strict";

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

interface FakeState {
  uploadedPaths: Set<string>;
  uploadCalls: { path: string; options: unknown }[];
  assetInsertShouldFail: boolean;
  uploadToDrive: () => Promise<{ webViewLink: string } | null>;
}

// mock.module() throws if called twice for the same specifier without restoring in between --
// mocked exactly once here (module load time), with functions that read/write through a
// reassignable `current` pointer, so each test gets fresh, isolated state without re-registering
// the module mocks. Same pattern as buildZipArchive.test.ts.
let current: FakeState;
function freshState(): FakeState {
  current = {
    uploadedPaths: new Set(),
    uploadCalls: [],
    assetInsertShouldFail: false,
    uploadToDrive: async () => null,
  };
  return current;
}
freshState();

mock.module("@/lib/studio/supabaseClient", {
  exports: {
    DESIGN_UPLOADS_BUCKET: "design-uploads",
    createStudioClient: () => ({
      storage: {
        from: (_bucket: string) => ({
          upload: async (path: string, _bytes: Buffer, options: unknown) => {
            current.uploadCalls.push({ path, options });
            // Real Supabase Storage behavior being modeled: upsert:false + an existing object at
            // that path is an error, never a silent overwrite.
            if (current.uploadedPaths.has(path)) {
              return { error: { message: "The resource already exists", statusCode: "409" } };
            }
            current.uploadedPaths.add(path);
            return { error: null };
          },
          getPublicUrl: (path: string) => ({ data: { publicUrl: `https://project.supabase.co/storage/v1/object/public/design-uploads/${path}` } }),
        }),
      },
      from: (table: string) => {
        if (table !== "Asset") throw new Error(`fakeStudioClient: unexpected table "${table}"`);
        return {
          insert: (row: Record<string, unknown>) => ({
            select: () => ({
              single: async () =>
                current.assetInsertShouldFail
                  ? { data: null, error: { message: "simulated insert failure" } }
                  : { data: { id: `asset-${row.storagePath}` }, error: null },
            }),
          }),
        };
      },
    }),
  },
});
mock.module("@/lib/automation/drive", {
  exports: { uploadToDrive: (...args: unknown[]) => current.uploadToDrive.apply(null, args as []) },
});

// Fresh cache-busted import per test (same pattern as buildZipArchive.test.ts) -- keeps each
// test's module instance isolated rather than relying on any shared top-level import.
async function freshSaveUpload(tag: string) {
  return import(`./saveUpload.ts?t=${Date.now()}-${tag}`) as Promise<typeof import("./saveUpload.ts")>;
}

function pngFile(name = "logo.png"): File {
  return new File([PNG_SIGNATURE], name, { type: "image/png" });
}

test("SECURITY/CORRECTNESS -- two uploads in the same session get different storage paths, never the same path twice", async () => {
  const state = freshState();
  const { saveUpload, isSaveUploadError } = await freshSaveUpload("1");
  const first = await saveUpload({ sessionToken: "sess-1", file: pngFile(), category: "studio-image", mirrorToDrive: false });
  const second = await saveUpload({ sessionToken: "sess-1", file: pngFile(), category: "studio-image", mirrorToDrive: false });

  assert.ok(!isSaveUploadError(first) && !isSaveUploadError(second));
  if (isSaveUploadError(first) || isSaveUploadError(second)) return;
  assert.notEqual(first.storagePath, second.storagePath, "uploading the same filename twice must never reuse the first upload's path");
  assert.equal(state.uploadCalls.length, 2);
  assert.equal(state.uploadCalls.every((c) => (c.options as { upsert?: boolean }).upsert === false), true, "every upload call must pass upsert:false -- a collision must be a real error, never a silent overwrite");
});

test("SECURITY -- a simulated storage path collision (upsert:false conflict) is returned as an honest error, never treated as success", async () => {
  freshState();
  const { saveUpload, isSaveUploadError } = await freshSaveUpload("2");
  const originalRandomUUID = crypto.randomUUID;
  // Force the "impossible" case -- a UUID collision -- to prove the collision path is actually
  // wired to a real failure, not just untested.
  crypto.randomUUID = (() => "00000000-0000-0000-0000-000000000000") as typeof crypto.randomUUID;
  try {
    const first = await saveUpload({ sessionToken: "sess-collision", file: pngFile(), category: "studio-image", mirrorToDrive: false });
    assert.ok(!isSaveUploadError(first));
    const second = await saveUpload({ sessionToken: "sess-collision", file: pngFile("logo2.png"), category: "studio-image", mirrorToDrive: false });
    assert.ok(isSaveUploadError(second), "a colliding path must be reported as an error, never silently reported as a successful save");
  } finally {
    crypto.randomUUID = originalRandomUUID;
  }
});

test("storage paths are scoped under the caller's own sessionToken, not a shared/global prefix", async () => {
  freshState();
  const { saveUpload, isSaveUploadError } = await freshSaveUpload("3");
  const result = await saveUpload({ sessionToken: "session-abc-123", file: pngFile(), category: "studio-image", mirrorToDrive: false });
  assert.ok(!isSaveUploadError(result));
  if (isSaveUploadError(result)) return;
  assert.match(result.storagePath, /^session-abc-123\//, "the storage path must be namespaced under the uploader's own session");
});

test("content-type stored comes from real detected bytes, not the client-declared file.type", async () => {
  const state = freshState();
  const { saveUpload, isSaveUploadError } = await freshSaveUpload("4");
  // Declares itself with a bogus MIME type -- the point is the *stored* content-type, derived
  // from real magic bytes (PNG), must never trust the browser's declared MIME type.
  const file = new File([PNG_SIGNATURE], "logo.png", { type: "application/x-whatever-the-client-claims" });
  const result = await saveUpload({ sessionToken: "sess-ct", file, category: "studio-image", mirrorToDrive: false });
  assert.ok(!isSaveUploadError(result));
  const uploadCall = state.uploadCalls[state.uploadCalls.length - 1];
  assert.equal((uploadCall.options as { contentType?: string }).contentType, "image/png", "stored content-type must be derived from real magic bytes, not the spoofable file.type header");
});

test("a mismatched extension (real PNG bytes, .jpg filename) is rejected as a customer error, not silently accepted", async () => {
  const state = freshState();
  const { saveUpload, isSaveUploadError } = await freshSaveUpload("5");
  const file = new File([PNG_SIGNATURE], "logo.jpg", { type: "image/jpeg" });
  const result = await saveUpload({ sessionToken: "sess-mismatch", file, category: "studio-image", mirrorToDrive: false });
  assert.ok(isSaveUploadError(result));
  if (!isSaveUploadError(result)) return;
  assert.equal(result.status, 422);
  assert.equal(state.uploadCalls.length, 0, "a content/extension mismatch must be rejected before any storage write is attempted");
});

test("an oversized file for its category is rejected before any storage write is attempted", async () => {
  const state = freshState();
  const { saveUpload, isSaveUploadError } = await freshSaveUpload("6");
  const oversized = Buffer.concat([PNG_SIGNATURE, Buffer.alloc(26 * 1024 * 1024)]);
  const file = new File([oversized], "logo.png", { type: "image/png" });
  const result = await saveUpload({ sessionToken: "sess-big", file, category: "studio-image", mirrorToDrive: false });
  assert.ok(isSaveUploadError(result));
  if (!isSaveUploadError(result)) return;
  assert.equal(result.status, 422);
  assert.equal(state.uploadCalls.length, 0);
});

test("an Asset tracking-row insert failure is a hard failure even though the bytes are already safely stored -- no silently untracked file", async () => {
  const state = freshState();
  state.assetInsertShouldFail = true;
  const { saveUpload, isSaveUploadError } = await freshSaveUpload("7");
  const result = await saveUpload({ sessionToken: "sess-trackfail", file: pngFile(), category: "studio-image", mirrorToDrive: false });
  assert.ok(isSaveUploadError(result), "losing the tracking row must surface as an error, not a silent partial success");
});

test("Drive mirroring is best-effort -- a Drive failure never fails the upload itself", async () => {
  const state = freshState();
  state.uploadToDrive = async () => {
    throw new Error("simulated Drive outage");
  };
  const { saveUpload, isSaveUploadError } = await freshSaveUpload("8");
  const result = await saveUpload({ sessionToken: "sess-drive", file: pngFile(), category: "production-file", mirrorToDrive: true });
  assert.ok(!isSaveUploadError(result), "a Drive mirror failure must never fail the whole upload -- the file is already safely in Supabase Storage");
  if (isSaveUploadError(result)) return;
  assert.equal(result.driveLink, null);
});
