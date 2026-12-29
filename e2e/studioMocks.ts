import type { Page } from "@playwright/test";
import type { DesignSideType } from "@/lib/studio/types";

/** Mocks every Supabase-backed Studio API route at the browser network layer, so a real-browser
 *  Studio test exercises the ACTUAL client-side React/Konva/Three.js code for real, while never
 *  sending a real request to Supabase -- this environment's .env.local has no
 *  SUPABASE_SERVICE_ROLE_KEY/SUPABASE keys configured at all, and the task explicitly forbids
 *  writing to live Supabase regardless. Route interception happens in the browser before the
 *  request reaches the dev server, so the real Next.js route handlers never run for these calls.
 *
 *  Shapes here match the real route handlers exactly (src/app/api/studio/**\/route.ts) as of
 *  2026-11-18 -- see src/lib/studio/types.ts for the full DesignProjectRecord contract. */

const PROJECT_ID = "e2e-test-project";
// Round 5 Phase 1/5: the id POST /api/studio/[id]/revise "creates" when a test exercises
// CartView's Revise control -- a distinct, fixed id (not a fresh UUID) so this mock stays
// deterministic across test runs, same reasoning as PROJECT_ID itself above.
const REVISED_PROJECT_ID = "e2e-test-project-revised";

export interface MockProjectOptions {
  /** "mug-wrap" (drinkware -- requiresQuote, routes Approve straight to the Quote wizard), "front"
   *  (apparel -- has real priceTiers, routes Approve into the real cart), or "canvas-face" (Round 4
   *  Phase 3 -- real Studio editor, but requiresQuote per canvasPrintCustomization.ts regardless
   *  of this mock's pricingSnapshot, since StudioClient derives that from categorySlug/
   *  subcategorySlug, not from the project record's own pricingSnapshot field). */
  sideType: "mug-wrap" | "front" | "canvas-face";
  /** Set to null for canvas-face (no automated price exists for any configuration -- see
   *  wallArtsCatalog.ts); every other sideType keeps the existing non-null synthetic snapshot. */
  pricingSnapshot?: null;
  productSlug: string;
  categorySlug: string;
  subcategorySlug: string;
  productName: string;
  /** Defaults to "Test Colour" -- override with a real catalogue colour name (paired with
   *  `mockupImages` below) when a test needs the REAL per-colour garment photo resolution path
   *  (backgroundUrlFor() in printAreas.ts keys off this exact string), not just the Studio editor
   *  chrome itself. */
  colourName?: string;
  /** Defaults to `{}` (no photo -- MockupImageLayer renders nothing, which is correct for the
   *  generic drinkware/paper-product tests that don't care about photo resolution at all). The
   *  real POST /api/studio route computes these from the product's actual supplier-sourced
   *  colour images server-side; set this explicitly to a real `cdn.ssactivewear.com`/
   *  `media.sanmarcanada.com` URL to exercise that exact resolved path in a test (e.g. Phase 4's
   *  Studio-canvas CORS/load-resilience verification), since this mock otherwise bypasses the
   *  real server-side resolution entirely. */
  mockupImages?: Partial<Record<"front" | "back", string>>;
  /** Defaults to a single "One size" row (24 units) -- set this to exercise a genuine multi-size
   *  CUSTOM cart line (e.g. S/M/L), the shape CartView's per-size revise control (Round 5 follow-up
   *  to Phase 1/5) is actually for. `totalQuantity` is always derived as this array's own sum, same
   *  as the real reviseDesignProject() does, so the two can never drift apart in this mock. */
  initialSizeBreakdown?: { size: string; qty: number }[];
}

function emptyProjectRecord(
  opts: MockProjectOptions,
  objects: unknown[] = [],
  override: {
    id?: string;
    totalQuantity?: number;
    sizeBreakdown?: { size: string; qty: number }[];
    dims?: { printAreaWidth: number; printAreaHeight: number };
  } = {},
) {
  const dims =
    override.dims ??
    (opts.sideType === "mug-wrap"
      ? { printAreaWidth: 8, printAreaHeight: 3.3 }
      : opts.sideType === "canvas-face"
        ? { printAreaWidth: 8, printAreaHeight: 8 }
        : { printAreaWidth: 12, printAreaHeight: 16 });
  const totalQuantity = override.totalQuantity ?? 24;
  return {
    id: override.id ?? PROJECT_ID,
    productSlug: opts.productSlug,
    categorySlug: opts.categorySlug,
    subcategorySlug: opts.subcategorySlug,
    productName: opts.productName,
    brandName: "Maple Imprint",
    colourName: opts.colourName ?? "Test Colour",
    sizeBreakdown: override.sizeBreakdown ?? [{ size: "One size", qty: totalQuantity }],
    totalQuantity,
    productTemplateVersion: "e2e-test",
    pricingSnapshot:
      opts.pricingSnapshot === null
        ? null
        : {
            unitBasePrice: 12,
            designFee: 0,
            chartFirstLocationCost: 4,
            chartAdditionalLocationCost: 2,
            quantity: totalQuantity,
            total: (12 + 4) * totalQuantity,
            printRuleVersion: "e2e-test",
          },
    mockupImages: opts.mockupImages ?? {},
    status: "draft",
    revision: 0,
    // Widened to DesignSideType (not just MockProjectOptions's own narrower 3-value union) so this
    // array's inferred element type matches sidesForProject()'s own return type below, which must
    // be able to hold any real sideType a test PATCHes (e.g. "left-sleeve" for Journey 23).
    sides: [{ id: "side-1", sideType: opts.sideType as DesignSideType, ...dims, objects }],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

/** Builds the `sides` array a GET/freeze response should return for PROJECT_ID, from whatever
 *  sideTypes have actually been PATCHed so far (Journey 23 -- "customize multiple decoration
 *  locations" -- saves objects under more than one real sideType, e.g. "front" and
 *  "left-sleeve", in the same project). Before any PATCH (or for every pre-existing single-
 *  location test, which only ever PATCHes `opts.sideType`), this returns exactly the same single-
 *  entry shape the old hardcoded `[{ sideType: opts.sideType, objects: savedObjectsBySide[opts.
 *  sideType] ?? [] }]` always did -- this is purely additive. "::revised" keys (the Revise-flow's
 *  own separate namespace) are excluded -- that flow has its own dedicated handlers below. */
function sidesForProject(
  opts: MockProjectOptions,
  savedObjectsBySide: Record<string, unknown[]>,
  dims: { printAreaWidth: number; printAreaHeight: number },
) {
  // Only pull printAreaWidth/printAreaHeight out of `dims` -- callers pass the default
  // single-entry side record here, which also carries its OWN `id`/`sideType`. Spreading
  // the whole thing would silently overwrite every entry's `sideType`/`id` with that
  // record's "front"/"side-1", which is exactly what happened before this fix (confirmed via
  // a real frozen design snapshot showing BOTH sides as `{id:"side-1",sideType:"front"}`).
  const { printAreaWidth, printAreaHeight } = dims;
  // Object.keys() always widens to string[] regardless of the Record's key type -- cast back to
  // DesignSideType since every real key this map ever holds comes from a PATCH's own
  // side.sideType (a real DesignSideType the app itself sent), e.g. "left-sleeve" for Journey 23.
  const sideTypes = Object.keys(savedObjectsBySide).filter((k) => !k.includes("::revised")) as DesignSideType[];
  if (sideTypes.length === 0) {
    return [{ id: "side-1", sideType: opts.sideType as DesignSideType, printAreaWidth, printAreaHeight, objects: [] }];
  }
  return sideTypes.map((sideType, i) => ({
    id: `side-${i + 1}`,
    sideType,
    printAreaWidth,
    printAreaHeight,
    objects: savedObjectsBySide[sideType],
  }));
}

/** Installs all the route mocks and returns the project id the test should navigate to
 *  (`/studio/${id}`). Objects saved via PATCH are kept in memory for the lifetime of the test so a
 *  reload (GET) reflects whatever was last autosaved -- this is what makes the "persists into
 *  cart/quote" and "layer order survives a reload" assertions meaningful rather than trivially
 *  true. */
export async function installStudioMocks(page: Page, opts: MockProjectOptions): Promise<string> {
  const savedObjectsBySide: Record<string, unknown[]> = {};
  let revisedQuantity: number | undefined;
  let revisedSizeBreakdown: { size: string; qty: number }[] | undefined;
  // Round 5 Phase 4: CanvasResizeEditor's save PATCHes a new printAreaWidth/Height alongside the
  // refit objects -- tracked here the same way savedObjectsBySide tracks object edits, so a reload
  // (GET) after a resize reflects the real new box, not the original fixed-dims one.
  let resizedDims: { printAreaWidth: number; printAreaHeight: number } | undefined;

  await page.route("**/api/studio", async (route) => {
    // ROUND 5C AUDIT (Section 4): this used to `route.continue()` for any non-POST method,
    // forwarding that request straight to the real network -- the exact class of bug a prior
    // round's journey26 test actually hit (one POST briefly escaped mocking via a misused
    // continue()). The real app never sends anything but POST here, so this branch is dead in
    // practice, but a fast, explicit 405 guarantees it STAYS dead rather than silently depending
    // on that never changing -- no request matching this pattern can ever reach a real backend.
    if (route.request().method() !== "POST") {
      await route.fulfill({ status: 405, json: { error: "unexpected method in e2e mock" } });
      return;
    }
    await route.fulfill({ json: { id: PROJECT_ID } });
  });

  const initialOverride = opts.initialSizeBreakdown
    ? { sizeBreakdown: opts.initialSizeBreakdown, totalQuantity: opts.initialSizeBreakdown.reduce((sum, s) => sum + s.qty, 0) }
    : {};

  await page.route(`**/api/studio/${PROJECT_ID}`, async (route) => {
    const method = route.request().method();
    if (method === "GET") {
      const record = emptyProjectRecord(opts, [], { dims: resizedDims, ...initialOverride });
      record.sides = sidesForProject(opts, savedObjectsBySide, record.sides[0]);
      await route.fulfill({ json: record });
      return;
    }
    if (method === "PATCH") {
      const body = route.request().postDataJSON() as {
        sides?: { sideType: string; objects: Record<string, unknown>[]; printAreaWidth?: number; printAreaHeight?: number }[];
      };
      for (const side of body.sides ?? []) {
        // The real PATCH payload deliberately omits `id` (StudioClient.tsx strips it before
        // sending -- new DesignObject rows get a fresh DB-generated id on insert). The real
        // server's next GET returns those real ids; this mock must do the same instead of
        // echoing the id-less objects back verbatim, or React sees duplicate/undefined keys for
        // every object on the next render (confirmed: without this, Chromium logs real "Each
        // child in a list should have a unique key prop" warnings from CanvasStage and
        // LayersPanel -- a mock-fidelity bug, not an app bug).
        savedObjectsBySide[side.sideType] = side.objects.map((o) => ({ ...o, id: crypto.randomUUID() }));
        if (side.printAreaWidth && side.printAreaHeight) {
          resizedDims = { printAreaWidth: side.printAreaWidth, printAreaHeight: side.printAreaHeight };
        }
      }
      await route.fulfill({ json: { ok: true } });
      return;
    }
    // Same ROUND 5C AUDIT (Section 4) fix as the bare /api/studio route above -- never forward an
    // unexpected method to the real network.
    await route.fulfill({ status: 405, json: { error: "unexpected method in e2e mock" } });
  });

  await page.route(`**/api/studio/${PROJECT_ID}/freeze`, async (route) => {
    const record = emptyProjectRecord(opts, [], { dims: resizedDims, ...initialOverride });
    record.sides = sidesForProject(opts, savedObjectsBySide, record.sides[0]);
    await route.fulfill({ json: { frozenRevision: 1, designSnapshot: record } });
  });

  await page.route(`**/api/studio/${PROJECT_ID}/locations`, async (route) => {
    await route.fulfill({ json: { ok: true } });
  });

  // Round 5 Phase 1/5: CartView's "Revise" control (+/- on a single-size CUSTOM line) calls this
  // with a new total quantity, then navigates to /studio/[newId] -- mocked the same way the rest
  // of this file mocks the real Supabase-backed routes, carrying the artwork already saved under
  // PROJECT_ID over to REVISED_PROJECT_ID so the "existing design, new quantity" claim is real,
  // not just a fresh empty project reappearing.
  await page.route(`**/api/studio/${PROJECT_ID}/revise`, async (route) => {
    // Same ROUND 5C AUDIT (Section 4) fix as above -- never forward an unexpected method to the
    // real network.
    if (route.request().method() !== "POST") {
      await route.fulfill({ status: 405, json: { error: "unexpected method in e2e mock" } });
      return;
    }
    const body = route.request().postDataJSON() as { totalQuantity: number; sizeBreakdown: { size: string; qty: number }[] };
    savedObjectsBySide[`${opts.sideType}::revised`] = savedObjectsBySide[opts.sideType] ?? [];
    revisedQuantity = body.totalQuantity;
    revisedSizeBreakdown = body.sizeBreakdown;
    await route.fulfill({ json: { id: REVISED_PROJECT_ID } });
  });

  await page.route(`**/api/studio/${REVISED_PROJECT_ID}`, async (route) => {
    const method = route.request().method();
    if (method === "GET") {
      const record = emptyProjectRecord(opts, savedObjectsBySide[`${opts.sideType}::revised`] ?? [], {
        id: REVISED_PROJECT_ID,
        totalQuantity: revisedQuantity ?? 24,
        sizeBreakdown: revisedSizeBreakdown,
      });
      await route.fulfill({ json: record });
      return;
    }
    if (method === "PATCH") {
      const body = route.request().postDataJSON() as { sides?: { sideType: string; objects: Record<string, unknown>[] }[] };
      for (const side of body.sides ?? []) {
        savedObjectsBySide[`${side.sideType}::revised`] = side.objects.map((o) => ({ ...o, id: crypto.randomUUID() }));
      }
      await route.fulfill({ json: { ok: true } });
      return;
    }
    // Same ROUND 5C AUDIT (Section 4) fix as above -- never forward an unexpected method to the
    // real network.
    await route.fulfill({ status: 405, json: { error: "unexpected method in e2e mock" } });
  });

  await page.route(`**/api/studio/${REVISED_PROJECT_ID}/freeze`, async (route) => {
    const record = emptyProjectRecord(opts, savedObjectsBySide[`${opts.sideType}::revised`] ?? [], {
      id: REVISED_PROJECT_ID,
      totalQuantity: revisedQuantity ?? 24,
      sizeBreakdown: revisedSizeBreakdown,
    });
    await route.fulfill({ json: { frozenRevision: 1, designSnapshot: record } });
  });

  // Returns a real, tiny, local static asset as the "uploaded" image URL -- genuinely loadable by
  // the browser (so natural-size/aspect-ratio logic runs for real) without depending on any
  // external network call or real Supabase Storage write.
  await page.route("**/api/studio/upload", async (route) => {
    await route.fulfill({
      json: { url: "/images/products/subcategories/drinkware/tumblers.webp", assetId: "e2e-mock-asset-id" },
    });
  });

  return PROJECT_ID;
}

export { PROJECT_ID as MOCK_STUDIO_PROJECT_ID };
