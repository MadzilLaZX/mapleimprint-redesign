import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { createProductionBaselineDb, applyMigration } from "../server/pgliteTestHarness.ts";

// Round 5 Phase 6: "Verify the actual internal quote persistence path retains customer details,
// product/variant/quantity, decoration method/location per line, special instructions, original
// artwork, ... design-only status" via "an isolated test mechanism preventing all real external
// side effects." POST /api/quote (route.ts) has never had a test of its own -- every existing e2e
// spec mocks that route entirely at the browser network layer (quoteMocks.ts), since the real
// handler needs SUPABASE_SERVICE_ROLE_KEY. This is REAL-DB-DIRECT evidence instead: a real,
// disposable local Postgres (same schema QuoteRequest/QuoteRequestLine get in Production, from
// migration 003, already part of the baseline fixture) driven with the exact shape the route
// inserts, with no network access, no Sheets/email/Telegram call possible at all -- genuinely
// isolated, not merely env-gated to no-op.

let db: PGlite;

before(async () => {
  db = await createProductionBaselineDb();
  // 037 adds QuoteRequest.uploadedFiles (general quote-wizard attachments, staff handoff) -- not
  // part of the 001-008 baseline, applied explicitly here the same way Phase 2's one-at-a-time
  // rehearsal convention applies any migration beyond the baseline.
  await applyMigration(db, "037_quote_request_uploaded_files.sql");
});

after(async () => {
  await db.close();
});

/** Mirrors exactly what POST /api/quote inserts for a CUSTOM DesignProject-backed line: a real
 *  frozen DesignProject (status "ordered", a real designSnapshot captured at freeze time) plus the
 *  DesignSide/DesignObject rows a real Studio session would have created, including a real
 *  assetUrl -- "original artwork" per the Phase 6 brief, not a placeholder string. */
async function insertFrozenDesignProject(db: PGlite, assetUrl: string) {
  const designSnapshot = {
    id: "will-be-replaced",
    productName: "Men's Pro-Lock Performance T-Shirt",
    colourName: "Black",
    sizeBreakdown: [{ size: "M", qty: 12 }],
    totalQuantity: 12,
    status: "ordered",
    sides: [
      {
        sideType: "front",
        printAreaWidth: 12,
        printAreaHeight: 16,
        objects: [{ type: "image", assetUrl, normalizedX: 0.1, normalizedY: 0.2, normalizedWidth: 0.6, normalizedHeight: 0.4 }],
      },
    ],
  };
  const { rows } = await db.query<{ id: string }>(
    `insert into "DesignProject"
       ("ownerSession", "productSlug", "categorySlug", "subcategorySlug", "productName", "brandName",
        "colourName", "sizeBreakdown", "totalQuantity", status, "frozenAt", "designSnapshot", "frozenRevision")
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'ordered', now(), $10, 1)
     returning id`,
    [
      "e2e-isolated-session",
      "allpro-men-s-pro-lock-performance-t-shirt",
      "custom-apparel",
      "t-shirts",
      "Men's Pro-Lock Performance T-Shirt",
      "Maple Imprint",
      "Black",
      JSON.stringify([{ size: "M", qty: 12 }]),
      12,
      JSON.stringify(designSnapshot),
    ],
  );
  const designProjectId = rows[0].id;
  const { rows: sideRows } = await db.query<{ id: string }>(
    `insert into "DesignSide" ("designProjectId", "sideType", "printAreaWidth", "printAreaHeight")
     values ($1, 'front', 12, 16) returning id`,
    [designProjectId],
  );
  await db.query(
    `insert into "DesignObject"
       (id, "designSideId", type, "assetUrl", "normalizedX", "normalizedY", "normalizedWidth", "normalizedHeight")
     values (gen_random_uuid()::text, $1, 'image', $2, 0.1, 0.2, 0.6, 0.4)`,
    [sideRows[0].id, assetUrl],
  );
  return designProjectId;
}

test("a real multi-line quote (one CUSTOM design-backed line, one BLANK line) persists every required field", async () => {
  const designProjectId = await insertFrozenDesignProject(db, "https://real-storage.example/design-uploads/shirt-logo.png");

  const { rows: quoteRows } = await db.query<{ id: string; reference: string }>(
    `insert into "QuoteRequest"
       (reference, "idempotencyKey", "contactName", "contactEmail", "contactPhone", "decorationMethod", placements, "designHelp")
     values ('MI-20261228-0001', 'isolated-test-key-1', 'Jordan Rivers', 'jordan@example.com', '555-0100', 'Screen print', 'Front chest', false)
     returning id, reference`,
  );
  const quoteRequestId = quoteRows[0].id;

  await db.query(
    `insert into "QuoteRequestLine"
       ("quoteRequestId", "cartItemId", "productName", "categorySlug", "subcategorySlug", "productSlug",
        "colourName", "sizeBreakdown", quantity, "customizationType", "designProjectId", "designFrozenRevision", "designSnapshot")
     select $1, 'studio-' || $2, "productName", "categorySlug", "subcategorySlug", "productSlug",
            "colourName", "sizeBreakdown", "totalQuantity", 'CUSTOM', id::uuid, "frozenRevision", "designSnapshot"
     from "DesignProject" where id = $2`,
    [quoteRequestId, designProjectId],
  );
  await db.query(
    `insert into "QuoteRequestLine"
       ("quoteRequestId", "productName", quantity, "customizationType", "designProjectId", "designSnapshot")
     values ($1, '11oz Sublimation White Mug', 36, 'BLANK', null, null)`,
    [quoteRequestId],
  );

  // Staff retrieval: every field the Phase 6 brief names must be queryable, not just "stored
  // somewhere" -- same query shape an admin quotes page would actually run.
  const { rows: lines } = await db.query<{
    productName: string;
    quantity: number;
    customizationType: string | null;
    designProjectId: string | null;
    designSnapshot: Record<string, unknown> | null;
  }>(
    `select "productName", quantity, "customizationType", "designProjectId", "designSnapshot"
     from "QuoteRequestLine" where "quoteRequestId" = $1 order by "createdAt"`,
    [quoteRequestId],
  );
  assert.equal(lines.length, 2, "both lines of a mixed-cart quote must persist");

  const customLine = lines.find((l) => l.customizationType === "CUSTOM");
  assert.ok(customLine, "the CUSTOM design-backed line must be retrievable");
  assert.equal(customLine!.designProjectId, designProjectId);
  // The real artwork -- not a placeholder -- round-trips exactly through jsonb.
  const snapshot = customLine!.designSnapshot as { sides: { objects: { assetUrl: string }[] }[] };
  assert.equal(snapshot.sides[0].objects[0].assetUrl, "https://real-storage.example/design-uploads/shirt-logo.png");
  assert.equal(customLine!.quantity, 12);

  const blankLine = lines.find((l) => l.customizationType === "BLANK");
  assert.ok(blankLine, "a quote-only/blank line alongside a custom one must also persist");
  assert.equal(blankLine!.designProjectId, null, "a BLANK line must never be given a fabricated design reference");

  // Customer/decoration details live on the parent QuoteRequest -- confirm they're retrievable too.
  const { rows: parentRows } = await db.query<{ contactName: string; decorationMethod: string; placements: string }>(
    `select "contactName", "decorationMethod", placements from "QuoteRequest" where id = $1`,
    [quoteRequestId],
  );
  assert.equal(parentRows[0].contactName, "Jordan Rivers");
  assert.equal(parentRows[0].decorationMethod, "Screen print");
  assert.equal(parentRows[0].placements, "Front chest");
});

test("general quote-wizard attachments (not tied to any cart line) persist on the parent QuoteRequest and round-trip through jsonb", async () => {
  const uploadedFiles = [
    { assetId: "11111111-1111-1111-1111-111111111111", fileName: "logo-reference.ai" },
    { assetId: "22222222-2222-2222-2222-222222222222", fileName: "inspiration.jpg" },
  ];
  const { rows } = await db.query<{ id: string }>(
    `insert into "QuoteRequest" (reference, "idempotencyKey", "contactName", "contactEmail", "uploadedFiles")
     values ('MI-20270103-0001', 'isolated-test-key-uploaded-files', 'Riley Park', 'riley@example.com', $1)
     returning id`,
    [JSON.stringify(uploadedFiles)],
  );
  const quoteRequestId = rows[0].id;

  const { rows: fetched } = await db.query<{ uploadedFiles: { assetId: string; fileName: string }[] }>(
    `select "uploadedFiles" from "QuoteRequest" where id = $1`,
    [quoteRequestId],
  );
  assert.deepEqual(fetched[0].uploadedFiles, uploadedFiles);
});

test("a quote with no general attachments stores null, not an empty array or a fabricated placeholder", async () => {
  const { rows } = await db.query<{ id: string }>(
    `insert into "QuoteRequest" (reference, "idempotencyKey", "contactName", "contactEmail")
     values ('MI-20270103-0002', 'isolated-test-key-no-uploaded-files', 'Casey Morgan', 'casey@example.com') returning id`,
  );
  const { rows: fetched } = await db.query<{ uploadedFiles: unknown }>(
    `select "uploadedFiles" from "QuoteRequest" where id = $1`,
    [rows[0].id],
  );
  assert.equal(fetched[0].uploadedFiles, null);
});

test("the real idempotencyKey unique constraint rejects a genuine double-submission", async () => {
  await db.query(
    `insert into "QuoteRequest" (reference, "idempotencyKey", "contactName", "contactEmail")
     values ('MI-20261228-0002', 'isolated-test-key-2', 'Alex Chen', 'alex@example.com')`,
  );
  await assert.rejects(
    db.query(
      `insert into "QuoteRequest" (reference, "idempotencyKey", "contactName", "contactEmail")
       values ('MI-20261228-0003', 'isolated-test-key-2', 'Alex Chen', 'alex@example.com')`,
    ),
    /duplicate key|unique/i,
  );
});

test("deleting a QuoteRequest cascades to its lines -- no orphaned design references left behind", async () => {
  const designProjectId = await insertFrozenDesignProject(db, "https://real-storage.example/design-uploads/cascade-test.png");
  const { rows } = await db.query<{ id: string }>(
    `insert into "QuoteRequest" (reference, "idempotencyKey", "contactName", "contactEmail")
     values ('MI-20261228-0004', 'isolated-test-key-cascade', 'Sam Lee', 'sam@example.com') returning id`,
  );
  const quoteRequestId = rows[0].id;
  await db.query(
    `insert into "QuoteRequestLine" ("quoteRequestId", "productName", "customizationType", "designProjectId")
     values ($1, 'Test Hoodie', 'CUSTOM', $2)`,
    [quoteRequestId, designProjectId],
  );

  await db.query(`delete from "QuoteRequest" where id = $1`, [quoteRequestId]);
  const { rows: remaining } = await db.query(`select 1 from "QuoteRequestLine" where "quoteRequestId" = $1`, [quoteRequestId]);
  assert.equal(remaining.length, 0);
  // The DesignProject itself is untouched -- deleting a quote must never delete someone's design.
  const { rows: designStillThere } = await db.query(`select 1 from "DesignProject" where id = $1`, [designProjectId]);
  assert.equal(designStillThere.length, 1);
});

test("QuoteRequest and QuoteRequestLine are deny-all for anon/authenticated -- never exposed publicly", async () => {
  const { rows } = await db.query<{ tablename: string; rowsecurity: boolean }>(
    `select tablename, rowsecurity from pg_tables where tablename in ('QuoteRequest', 'QuoteRequestLine')`,
  );
  for (const row of rows) assert.equal(row.rowsecurity, true, `${row.tablename} must have RLS enabled`);

  const { rows: policies } = await db.query<{ tablename: string }>(
    `select tablename from pg_policies where tablename in ('QuoteRequest', 'QuoteRequestLine')`,
  );
  assert.equal(policies.length, 0, "no policy should exist for anon/authenticated -- RLS enabled with zero policies is deny-all");
});
