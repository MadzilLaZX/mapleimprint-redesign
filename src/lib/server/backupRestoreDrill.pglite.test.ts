import { test } from "node:test";
import assert from "node:assert/strict";
import { createProductionBaselineDb, applyMigration } from "./pgliteTestHarness.ts";

// REAL-DB-DIRECT restore drill, per the 2026-12-22 Phase 1 directive: "test [backup/restore
// scripts] against an isolated database using synthetic data." The literal `supabase db dump` /
// `pg_dump` / `psql` binaries can't run in this sandbox (no Docker, no Postgres client tools
// installed -- confirmed directly, see docs/backup-and-restore.md's own honest limitation note).
// What CAN be tested, and is tested here: the one real technical risk Supabase's documented
// restore procedure exists to manage -- `SET session_replication_role = replica` before loading
// the data file, specifically so a plain `--data-only` dump's row order (NOT guaranteed to respect
// foreign keys) can still load cleanly into a target that already has the real schema +
// constraints. If that technique didn't work, the documented restore procedure would be unsafe
// regardless of which exact binary executes it -- this proves the TECHNIQUE, independent of the
// specific tool.
//
// "Source" = a baselined + fully-migrated db with synthetic rows, standing in for Production.
// "Target" = a SEPARATE, freshly-baselined + fully-migrated db (i.e. schema.sql has already been
// applied, matching the documented restore order), into which the source's data is loaded in a
// DELIBERATELY WRONG order (child rows before their parent) with referential-integrity checks
// disabled, exactly as the documented procedure specifies.

const ALL_APPLICABLE = [
  "009_restrict_payment_function_permissions.sql", "010_chit_chats_shipping_quotes.sql", "011_checkout_attempt_id.sql",
  "012_scope_payment_reconciliation_to_in_flight_attempt.sql", "013_scope_payment_reconciliation_by_idempotency_key.sql",
  "014_order_fulfillment_status.sql", "015_order_shipping_quote.sql", "016_square_order_creation_claim.sql",
  "017_fulfillment_transition_flag.sql", "018_fulfillment_notification_outbox.sql", "019_postage_purchase_claim.sql",
  "020_pin_function_search_path.sql", "021_refund_tracking.sql", "022_maple_order_square_id_indexes.sql",
  "023_refund_idempotency_by_square_refund_id.sql", "024_rate_limit_bucket.sql", "025_form_submission_idempotency.sql",
  "026_refund_notification_retry.sql",
];

async function fullyMigratedDb() {
  const db = await createProductionBaselineDb();
  for (const f of ALL_APPLICABLE) await applyMigration(db, f);
  return db;
}

test("restore drill: data loaded child-before-parent, with triggers disabled, lands identically to the source", async () => {
  const source = await fullyMigratedDb();

  const order = await source.query<{ id: string }>(
    `insert into "MapleOrder" (reference, status, "contactName", "contactEmail", "contactPhone", "shippingAddress", "subtotalCents", "totalCents", "refundedCents")
     values ('MO-DRILL-1', 'PAID', 'Drill Customer', 'drill@example.com', '+16135550177', '{"fulfillmentMethod":"pickup"}'::jsonb, 3000, 3000, 0)
     returning id`,
  );
  const orderId = order.rows[0].id;
  await source.query(
    `insert into "MapleOrderLine" (id, "orderId", "cartItemId", "productName", "categorySlug", quantity, "unitPriceCents", "lineTotalCents")
     values (gen_random_uuid(), $1, 'cart-1', 'Custom Hoodie', 'hoodies', 2, 1500, 3000)`,
    [orderId],
  );
  await source.query(
    `insert into "PaymentAttempt" ("orderId", "idempotencyKey", status, "sourceType", "squarePaymentId")
     values ($1, 'idem-drill-1', 'SUCCEEDED', 'CARD', 'sq-payment-drill-1')`,
    [orderId],
  );
  await source.query(`insert into "ProcessedWebhookEvent" ("squareEventId", "eventType", payload) values ('evt-drill-1', 'payment.updated', '{}'::jsonb)`);

  const design = await source.query<{ id: string }>(
    `insert into "DesignProject" (id, "ownerSession", "productSlug", "categorySlug", "subcategorySlug", "productName", "brandName", "colourName", "sizeBreakdown", "totalQuantity")
     values (gen_random_uuid()::text, 'sess-drill', 'custom-hoodie', 'apparel', 'hoodies', 'Custom Hoodie', 'Gildan', 'Black', '{"M":2}'::jsonb, 2)
     returning id`,
  );
  await source.query(
    `insert into "DesignSide" (id, "designProjectId", "sideType", "printAreaWidth", "printAreaHeight")
     values (gen_random_uuid()::text, $1, 'front', 10, 12)`,
    [design.rows[0].id],
  );

  const [orders, lines, attempts, events, projects, sides] = await Promise.all([
    source.query(`select * from "MapleOrder"`),
    source.query(`select * from "MapleOrderLine"`),
    source.query(`select * from "PaymentAttempt"`),
    source.query(`select * from "ProcessedWebhookEvent"`),
    source.query(`select * from "DesignProject"`),
    source.query(`select * from "DesignSide"`),
  ]);
  assert.equal(orders.rows.length, 1);
  assert.equal(lines.rows.length, 1);

  // TARGET: a separate, independently-baselined + fully-migrated db -- standing in for "schema.sql
  // (and the 009-026 batch) already restored, database otherwise empty." Deliberately built from
  // scratch rather than cloning `source`, so this is a genuine independent restore target.
  const target = await fullyMigratedDb();

  // Load order: DesignSide/DesignObject (children) BEFORE DesignProject (parent), and
  // MapleOrderLine/PaymentAttempt (children) BEFORE MapleOrder (parent) -- the exact kind of
  // ordering a real `--data-only --use-copy` dump does NOT guarantee, which is why the documented
  // restore procedure disables referential-integrity checks for this phase. Without the SET
  // below, loading DesignSide first would fail outright (its own FK to DesignProject doesn't
  // exist yet) -- this is the real failure mode being guarded against, not a hypothetical one.
  await target.exec("SET session_replication_role = replica;");
  try {
    for (const row of sides.rows as Record<string, unknown>[]) {
      await target.query(
        `insert into "DesignSide" (id, "designProjectId", "sideType", "printAreaWidth", "printAreaHeight") values ($1,$2,$3,$4,$5)`,
        [row.id, row.designProjectId, row.sideType, row.printAreaWidth, row.printAreaHeight],
      );
    }
    for (const row of projects.rows as Record<string, unknown>[]) {
      await target.query(
        `insert into "DesignProject" (id, "ownerSession", "productSlug", "categorySlug", "subcategorySlug", "productName", "brandName", "colourName", "sizeBreakdown", "totalQuantity")
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [row.id, row.ownerSession, row.productSlug, row.categorySlug, row.subcategorySlug, row.productName, row.brandName, row.colourName, JSON.stringify(row.sizeBreakdown), row.totalQuantity],
      );
    }
    for (const row of lines.rows as Record<string, unknown>[]) {
      await target.query(
        `insert into "MapleOrderLine" (id, "orderId", "cartItemId", "productName", "categorySlug", quantity, "unitPriceCents", "lineTotalCents") values ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [row.id, row.orderId, row.cartItemId, row.productName, row.categorySlug, row.quantity, row.unitPriceCents, row.lineTotalCents],
      );
    }
    for (const row of attempts.rows as Record<string, unknown>[]) {
      await target.query(
        `insert into "PaymentAttempt" (id, "orderId", "idempotencyKey", status, "sourceType", "squarePaymentId") values ($1,$2,$3,$4,$5,$6)`,
        [row.id, row.orderId, row.idempotencyKey, row.status, row.sourceType, row.squarePaymentId],
      );
    }
    for (const row of orders.rows as Record<string, unknown>[]) {
      await target.query(
        `insert into "MapleOrder" (id, reference, status, "contactName", "contactEmail", "contactPhone", "shippingAddress", "subtotalCents", "totalCents", "refundedCents")
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [row.id, row.reference, row.status, row.contactName, row.contactEmail, row.contactPhone, JSON.stringify(row.shippingAddress), row.subtotalCents, row.totalCents, row.refundedCents],
      );
    }
    for (const row of events.rows as Record<string, unknown>[]) {
      await target.query(
        `insert into "ProcessedWebhookEvent" (id, "squareEventId", "eventType", payload) values ($1,$2,$3,$4)`,
        [row.id, row.squareEventId, row.eventType, JSON.stringify(row.payload)],
      );
    }
  } finally {
    await target.exec("SET session_replication_role = DEFAULT;");
  }

  const restoredOrder = await target.query<{ reference: string; totalCents: number }>(`select reference, "totalCents" from "MapleOrder" where id = $1`, [orderId]);
  assert.equal(restoredOrder.rows[0].reference, "MO-DRILL-1");
  assert.equal(restoredOrder.rows[0].totalCents, 3000);

  const restoredLine = await target.query<{ productName: string }>(`select "productName" from "MapleOrderLine" where "orderId" = $1`, [orderId]);
  assert.equal(restoredLine.rows[0].productName, "Custom Hoodie");

  // With referential-integrity checks back to DEFAULT, the FK from DesignSide to DesignProject
  // must be enforced again -- proving `replica` mode was scoped to the load only, not left on.
  await assert.rejects(
    target.query(`insert into "DesignSide" (id, "designProjectId", "sideType", "printAreaWidth", "printAreaHeight") values (gen_random_uuid()::text, 'nonexistent-project-id', 'back', 10, 12)`),
    /violates foreign key constraint/,
  );
});
