import { test, mock } from "node:test";
import assert from "node:assert/strict";
import type { LineFileInventory } from "./fileInventory.ts";

/** Round 5B Section 10: buildZipArchive.ts had zero isolated test coverage before this file --
 *  fileInventory.ts's own *.test.ts only proves which files/URLs get RESOLVED, never that they
 *  land in the final archive under the right folder/name, or that a missing/unfetchable file is
 *  skipped without crashing the whole download. This is the actual completing half of the
 *  design-to-quote/order artwork handoff the directive's Section 10 asks be isolable-tested.
 *
 *  Fakes the real `archiver` package (mock.module, same --experimental-test-module-mocks this
 *  whole test suite already runs under) rather than parsing a real zip binary -- there is no
 *  zip-reading library in this project's dependencies, and adding one just for this test is a
 *  bigger footprint than recording the exact (name, content) pairs buildZipArchive hands to
 *  archiver's own, separately-trusted `.append()`. */

type RecordedEntry = { name: string; content: string | Buffer };
type FakeState = { entries: RecordedEntry[]; finalized: boolean };

// mock.module() throws if called twice for the same specifier without restoring in between --
// mocked exactly once here, with a class that reads/writes through a reassignable `current`
// pointer, so each test gets a fresh, isolated state without re-registering the module mock.
let current: FakeState = { entries: [], finalized: false };
class FakeZipArchive {
  append(data: string | Buffer, opts: { name: string }) {
    current.entries.push({ name: opts.name, content: data });
  }
  finalize() {
    current.finalized = true;
  }
}
mock.module("archiver", { exports: { ZipArchive: FakeZipArchive } });

function installFakeArchiver(): FakeState {
  current = { entries: [], finalized: false };
  return current;
}

function baseLine(overrides: Partial<LineFileInventory> = {}): LineFileInventory {
  return {
    lineIndex: 0,
    productName: "Test Product",
    colourName: null,
    quantity: 1,
    sizeBreakdown: null,
    customizationType: null,
    designProjectId: null,
    exportStatus: null,
    exportError: null,
    designSnapshot: null,
    assets: [],
    production: [],
    preview: [],
    assistanceBrief: null,
    ...overrides,
  };
}

const HEADER = {
  type: "quote" as const,
  reference: "MQ-TEST123",
  customerName: "Jamie Customer",
  customerEmail: "jamie@example.com",
  createdAt: "2026-12-29T00:00:00.000Z",
};

test("buildZipArchive: always writes a manifest.json first, describing every line", async () => {
  const state = installFakeArchiver();
  const { buildZipArchive } = await import(`./buildZipArchive.ts?t=${Date.now()}-1`);
  const lines = [baseLine({ lineIndex: 0, productName: "Custom Mug", quantity: 3, exportStatus: "EXPORTED" })];
  buildZipArchive(HEADER, lines);

  assert.equal(state.entries[0].name, "manifest.json");
  const manifest = JSON.parse(state.entries[0].content as string);
  assert.equal(manifest.reference, "MQ-TEST123");
  assert.equal(manifest.lines[0].productName, "Custom Mug");
  assert.equal(manifest.lines[0].quantity, 3);
  assert.equal(manifest.lines[0].exportStatus, "EXPORTED");
});

test("buildZipArchive: each line's files land under a slugified `<lineIndex>-<product-name>/` folder, organized by kind", async () => {
  const state = installFakeArchiver();
  globalThis.fetch = (async (url: string) => ({ ok: true, arrayBuffer: async () => Buffer.from(`body for ${url}`) })) as typeof fetch;
  const { buildZipArchive } = await import(`./buildZipArchive.ts?t=${Date.now()}-2`);

  const lines = [
    baseLine({
      lineIndex: 2,
      productName: "Men's Pro-Lock T-Shirt!!",
      designSnapshot: { id: "p1" } as unknown as LineFileInventory["designSnapshot"],
      assets: [{ originalFileName: "logo.png", url: "https://files.example/logo.png", fileSizeBytes: 100 }],
      production: [{ sideType: "front", pngUrl: "https://files.example/front.png", svgUrl: "https://files.example/front.svg" }],
      preview: [{ sideType: "front", url: "https://files.example/preview-front.png" }],
      assistanceBrief: { vibe: "bold" },
    }),
  ];
  buildZipArchive(HEADER, lines);
  // appendAllFiles runs detached (buildZipArchive doesn't await it) -- give its microtasks/fetches
  // a turn to resolve before asserting, same as the real route handler relies on archive.finalize()
  // firing only once appendAllFiles's own promise settles.
  await new Promise((r) => setTimeout(r, 50));

  const names = state.entries.map((e) => e.name).sort();
  assert.deepEqual(names, [
    "2-men-s-pro-lock-t-shirt/assets/logo.png",
    "2-men-s-pro-lock-t-shirt/design/design.json",
    "2-men-s-pro-lock-t-shirt/designers-choice-brief.json",
    "2-men-s-pro-lock-t-shirt/preview/front.png",
    "2-men-s-pro-lock-t-shirt/production/front.png",
    "2-men-s-pro-lock-t-shirt/production/front.svg",
    "manifest.json",
  ]);
  assert.ok(state.finalized, "archive.finalize() must be called once every file is appended");
});

test("buildZipArchive: a file whose URL is null (fileInventory's fail-secure signal) is silently skipped, not a crash or a broken entry", async () => {
  const state = installFakeArchiver();
  globalThis.fetch = (async () => {
    throw new Error("fetch should never be called for a null url");
  }) as unknown as typeof fetch;
  const { buildZipArchive } = await import(`./buildZipArchive.ts?t=${Date.now()}-3`);

  const lines = [baseLine({ assets: [{ originalFileName: "missing.png", url: null, fileSizeBytes: null }] })];
  buildZipArchive(HEADER, lines);
  await new Promise((r) => setTimeout(r, 50));

  assert.equal(state.entries.length, 1, "only manifest.json -- the null-url asset produces no archive entry at all");
  assert.equal(state.entries[0].name, "manifest.json");
  assert.ok(state.finalized);
});

test("buildZipArchive: a fetch that throws or returns a non-OK response is treated the same as a null url -- still finalizes, never crashes the whole download", async () => {
  const state = installFakeArchiver();
  globalThis.fetch = (async (url: string) => {
    if (url.includes("throws")) throw new Error("network blew up");
    return { ok: false, arrayBuffer: async () => Buffer.from("") } as Response;
  }) as typeof fetch;
  const { buildZipArchive } = await import(`./buildZipArchive.ts?t=${Date.now()}-4`);

  const lines = [
    baseLine({
      assets: [
        { originalFileName: "throws.png", url: "https://files.example/throws.png", fileSizeBytes: 1 },
        { originalFileName: "not-ok.png", url: "https://files.example/not-ok.png", fileSizeBytes: 1 },
      ],
    }),
  ];
  buildZipArchive(HEADER, lines);
  await new Promise((r) => setTimeout(r, 50));

  assert.equal(state.entries.length, 1, "neither asset makes it into the archive, but nothing throws out of buildZipArchive itself");
  assert.ok(state.finalized);
});

test("buildZipArchive: multiple lines each get their own folder, keyed by their own lineIndex -- never collide even with identical product names", async () => {
  const state = installFakeArchiver();
  globalThis.fetch = (async () => ({ ok: true, arrayBuffer: async () => Buffer.from("x") })) as typeof fetch;
  const { buildZipArchive } = await import(`./buildZipArchive.ts?t=${Date.now()}-5`);

  const lines = [
    baseLine({ lineIndex: 0, productName: "Hoodie", assets: [{ originalFileName: "a.png", url: "https://files.example/a.png", fileSizeBytes: 1 }] }),
    baseLine({ lineIndex: 1, productName: "Hoodie", assets: [{ originalFileName: "a.png", url: "https://files.example/a.png", fileSizeBytes: 1 }] }),
  ];
  buildZipArchive(HEADER, lines);
  await new Promise((r) => setTimeout(r, 50));

  const assetNames = state.entries.map((e) => e.name).filter((n) => n.endsWith("a.png"));
  assert.deepEqual(assetNames.sort(), ["0-hoodie/assets/a.png", "1-hoodie/assets/a.png"]);
});
