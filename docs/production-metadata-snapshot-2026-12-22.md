# Production metadata snapshot — 2026-12-22
**Schema/structure only — zero customer data. Captured via read-only queries; nothing here was written anywhere inside Production.**

This is the safe portion of Phase 1's backup requirement (schema, roles/grants, functions, RLS policies, migration history) — the DATA portion is explicitly NOT included here; see the Phase 1 report for why.

## Project identity
- `maple-imprint-catalogue`, ref `ovqkwedpwmuusnijbxro`, region `ca-central-1`, status `ACTIVE_HEALTHY`
- Postgres 17.6.1.155, organization plan: Free

## Migration history (as recorded by Supabase, verbatim)
Last applied: `008_supplier_product_weight` (version `20261111040530`). Full ordered history already documented in `docs/production-database-recovery-2026-12-22.md` section 2 — unchanged since that check.

## Installed extensions (4, excluding core `plpgsql`)
- `pgcrypto` 1.3 (schema `extensions`)
- `pg_stat_statements` 1.11 (schema `extensions`)
- `supabase_vault` 0.3.1 (schema `vault`)
- `uuid-ossp` 1.1 (schema `extensions`)

## Functions in `public` (exactly 1 — correctly matches migration 008's actual content: only migration 007 ever creates a function; 001–006/008 are all `alter table`)
```sql
CREATE OR REPLACE FUNCTION public.mark_order_paid_and_sync_attempt(p_order_id uuid, p_square_order_id text, p_square_payment_id text, p_raw_response jsonb DEFAULT NULL::jsonb)
 RETURNS TABLE(newly_paid boolean, order_reference text, contact_name text, contact_email text, total_cents integer, already_emailed boolean)
 LANGUAGE plpgsql
AS $function$
declare
  v_reference text;
  v_contact_name text;
  v_contact_email text;
  v_total_cents integer;
  v_email_sent_at timestamptz;
begin
  update "MapleOrder"
  set status = 'PAID',
      "squareOrderId" = p_square_order_id,
      "squarePaymentId" = p_square_payment_id,
      "updatedAt" = now()
  where id = p_order_id
    and status != 'PAID'
  returning "reference", "contactName", "contactEmail", "totalCents", "emailSentAt"
    into v_reference, v_contact_name, v_contact_email, v_total_cents, v_email_sent_at;

  if not found then
    return query select false, null::text, null::text, null::text, null::integer, null::boolean;
    return;
  end if;

  update "PaymentAttempt"
  set status = 'SUCCEEDED',
      "squarePaymentId" = p_square_payment_id,
      "rawResponse" = coalesce(p_raw_response, "rawResponse"),
      "failureReason" = null
  where "orderId" = p_order_id
    and status != 'SUCCEEDED';

  return query select true, v_reference, v_contact_name, v_contact_email, v_total_cents, (v_email_sent_at is not null);
end;
$function$
```
**Note**: this is the pre-009 version (no grant restriction yet — 009 is one of the outstanding migrations that fixes this). Confirms the live function body matches exactly what `007_mark_order_paid_atomic.sql` defines, byte for byte.

## RLS policies in `public` (4 tables have explicit policies; all 26 tables have RLS *enabled*)
Deny-all (RLS enabled, zero policies) — service-role only, never reachable by anon/authenticated: `Supplier`, `Brand`, `Category`, `MasterProduct`, `ProductVariant`, `SupplierProduct`, `SupplierVariantOffer`, `SupplierWarehouseInventory`, `ProductImage`, `MatchCandidate`, `PricingRule`, `MarkupRule`, `ManualPriceAdjustment`, `PricingSnapshot`, `SupplierSyncJob`, `SupplierProductSpec`, `MapleOrder`, `MapleOrderLine`, `PaymentAttempt`, `ProcessedWebhookEvent`, `QuoteRequest`, `QuoteRequestLine`.

Owner-session-scoped (anonymous Studio flow — a customer can only read/write their own in-progress design):
- `Asset.owner_all_asset`: `"ownerSession" = (request header x-mi-session)`
- `DesignProject.owner_all`: `"ownerSession" = (request header x-mi-session)`
- `DesignSide.owner_all_side`: joins to `DesignProject`, same header check
- `DesignObject.owner_all_object`: joins to `DesignSide` → `DesignProject`, same header check

All four policies are `cmd: ALL`, `roles: {public}` — identical `qual`/`with_check`, confirming read and write are equally scoped, not just read.

## Table row counts (counts only — no row content, confirming scale, not contents)
26 tables total. Customer-data tables: `MapleOrder` 4, `MapleOrderLine` 5, `PaymentAttempt` 4, `ProcessedWebhookEvent` 5, `QuoteRequest` 10, `QuoteRequestLine` 5, `Asset` 12, `DesignProject` 280, `DesignSide` 693, `DesignObject` 384. Catalogue-engine tables (Supplier/Brand/Category/MasterProduct/ProductVariant/etc.) unchanged from earlier checks this engagement.
