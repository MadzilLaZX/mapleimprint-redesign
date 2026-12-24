-- Reconstruction of the tables migrations 001-008 assume already exist, created directly against
-- Production outside any repo migration file (same finding as the 2026-12-22 rehearsal -- not
-- re-derived from memory this time, but from a fresh `information_schema.columns` query against
-- the real `ovqkwedpwmuusnijbxro` project run 2026-12-22, read-only). Column names, types,
-- nullability, and defaults below are copied from that live query, not invented.
--
-- Deliberately OMITTED: the ~15 catalogue-engine tables (Supplier, Brand, Category, MasterProduct,
-- ProductVariant, SupplierVariantOffer, SupplierWarehouseInventory, ProductImage, MatchCandidate,
-- PricingRule/MarkupRule/ManualPriceAdjustment/PricingSnapshot, SupplierSyncJob,
-- SupplierProductSpec) and FOREIGN KEYS that would point into them (e.g. SupplierProduct.supplierId
-- -> Supplier.id) -- none of migrations 001-027 ever reads, writes, or alters any of those tables,
-- so they're out of scope for this rehearsal. SupplierProduct itself IS included (migration 008
-- alters it) but without its real supplierId/masterProductId foreign keys, since recreating that
-- entire catalogue schema just to satisfy an FK constraint migration 008 never touches would be
-- scope creep with no verification value.
--
-- Also note: MapleOrderLine.designProjectId is `uuid` while DesignProject.id is `text` -- a real
-- type mismatch confirmed by the live query, meaning there is genuinely NO enforceable foreign key
-- between these two tables today (association is by convention in application code only). Not
-- recreated as an FK here because the real schema doesn't have one either.

create table "Asset" (
  id uuid primary key default gen_random_uuid(),
  "ownerSession" text not null,
  "originalFileName" text not null,
  "storageBucket" text not null default 'design-uploads',
  "storagePath" text not null,
  "publicUrl" text not null,
  "declaredMimeType" text null,
  "detectedMimeType" text null,
  "fileSizeBytes" integer not null,
  kind text not null default 'upload',
  "derivedFromAssetId" uuid null references "Asset"(id),
  "derivationType" text null,
  "createdAt" timestamptz not null default now()
);

create table "DesignProject" (
  id text primary key default gen_random_uuid()::text,
  "ownerSession" text not null,
  "productSlug" text not null,
  "categorySlug" text not null,
  "subcategorySlug" text not null,
  "productName" text not null,
  "brandName" text not null,
  "colourName" text not null,
  "sizeBreakdown" jsonb not null,
  "totalQuantity" integer not null,
  "productTemplateVersion" text not null default 'v1-apparel-front-back',
  "pricingSnapshot" jsonb null,
  "mockupImages" jsonb not null default '{}'::jsonb,
  status text not null default 'draft',
  revision integer not null default 1,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now(),
  "frozenAt" timestamptz null,
  "designSnapshot" jsonb null,
  "frozenRevision" integer null,
  "exportStatus" text null,
  "exportedFiles" jsonb null,
  "exportError" text null,
  "exportedAt" timestamptz null,
  "previewFiles" jsonb null
);

create table "DesignSide" (
  id text primary key default gen_random_uuid()::text,
  "designProjectId" text not null references "DesignProject"(id) on delete cascade,
  "sideType" text not null,
  "printAreaWidth" double precision not null,
  "printAreaHeight" double precision not null
);

create table "DesignObject" (
  id text primary key default gen_random_uuid()::text,
  "designSideId" text not null references "DesignSide"(id) on delete cascade,
  type text not null,
  "assetUrl" text null,
  content text null,
  "fontFamily" text null,
  "fontSize" double precision null,
  fill text null,
  "normalizedX" double precision not null,
  "normalizedY" double precision not null,
  "normalizedWidth" double precision not null,
  "normalizedHeight" double precision not null,
  rotation double precision not null default 0,
  opacity double precision not null default 1,
  "zIndex" integer not null default 0,
  "createdAt" timestamptz not null default now(),
  "shapeKind" text null,
  name text null,
  hidden boolean not null default false,
  bold boolean not null default false,
  italic boolean not null default false,
  align text null,
  "letterSpacing" double precision null,
  "lineHeight" double precision null,
  curve double precision null,
  "strokeColor" text null,
  "strokeWidth" double precision null,
  "flipX" boolean not null default false,
  "flipY" boolean not null default false,
  "cropX" double precision null,
  "cropY" double precision null,
  "cropWidth" double precision null,
  "cropHeight" double precision null,
  underline boolean not null default false,
  strikethrough boolean not null default false,
  "textTransform" text null,
  "effectType" text null,
  "shadowColor" text null,
  "shadowOpacity" double precision null,
  "shadowBlur" double precision null,
  "shadowOffsetX" double precision null,
  "shadowOffsetY" double precision null,
  "bgColor" text null,
  "bgPadding" double precision null,
  "bgCornerRadius" double precision null,
  "assetId" uuid null references "Asset"(id)
);

create table "MapleOrder" (
  id uuid primary key default gen_random_uuid(),
  reference text not null,
  status text not null default 'PENDING_PAYMENT',
  "contactName" text not null,
  "contactEmail" text not null,
  "contactPhone" text not null,
  "shippingAddress" jsonb not null,
  "subtotalCents" integer not null,
  "taxCents" integer not null default 0,
  "shippingCents" integer not null default 0,
  "totalCents" integer not null,
  currency text not null default 'CAD',
  "squareOrderId" text null,
  "squarePaymentId" text null,
  "squareLocationId" text null,
  "emailSentAt" timestamptz null,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now(),
  constraint "MapleOrder_status_check" check (status in ('PENDING_PAYMENT', 'PAID', 'PAYMENT_FAILED', 'CANCELLED'))
);

create table "MapleOrderLine" (
  id uuid primary key default gen_random_uuid(),
  "orderId" uuid not null references "MapleOrder"(id) on delete cascade,
  "cartItemId" text not null,
  "productName" text not null,
  "categorySlug" text not null,
  "colourName" text null,
  "sizeBreakdown" jsonb null,
  quantity integer not null,
  "unitPriceCents" integer not null,
  "lineTotalCents" integer not null,
  "customizationType" text null,
  "designProjectId" uuid null,
  "designFrozenRevision" integer null,
  "designSnapshot" jsonb null,
  "createdAt" timestamptz not null default now()
);

create table "PaymentAttempt" (
  id uuid primary key default gen_random_uuid(),
  "orderId" uuid not null references "MapleOrder"(id) on delete cascade,
  "idempotencyKey" text not null,
  "squarePaymentId" text null,
  status text not null default 'CREATED',
  "sourceType" text not null,
  "failureReason" text null,
  "rawResponse" jsonb null,
  "createdAt" timestamptz not null default now()
);

create table "ProcessedWebhookEvent" (
  id uuid primary key default gen_random_uuid(),
  "squareEventId" text not null unique,
  "eventType" text not null,
  "receivedAt" timestamptz not null default now(),
  payload jsonb not null
);

create table "QuoteRequest" (
  id uuid primary key default gen_random_uuid(),
  reference text not null,
  status text not null default 'SUBMITTED',
  "contactName" text not null,
  "contactEmail" text not null,
  "contactPhone" text null,
  organization text null,
  "preferredContact" text null,
  "projectType" text null,
  "productDescription" text null,
  quantity text null,
  "budgetRange" text null,
  "decorationMethod" text null,
  placements text null,
  "designHelp" boolean not null default false,
  message text null,
  "neededBy" text null,
  "eventDate" text null,
  "deliveryMethod" text null,
  "postalCode" text null,
  score integer null,
  tags text[] null,
  "idempotencyKey" text null,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);

create table "QuoteRequestLine" (
  id uuid primary key default gen_random_uuid(),
  "quoteRequestId" uuid not null references "QuoteRequest"(id) on delete cascade,
  "cartItemId" text null,
  "productName" text not null,
  "categorySlug" text null,
  "subcategorySlug" text null,
  "productSlug" text null,
  "colourName" text null,
  "sizeBreakdown" jsonb null,
  quantity integer null,
  "customizationType" text null,
  "designProjectId" uuid null,
  "designFrozenRevision" integer null,
  "designSnapshot" jsonb null,
  "assistanceBrief" jsonb null,
  "createdAt" timestamptz not null default now()
);

-- matchStatus/status below are real Postgres enums in Production (information_schema reported
-- them as USER-DEFINED types "MatchStatus"/"SupplierProductStatus") -- recreated here with just
-- the one value each column's own default actually uses, since migration 008 never reads or
-- writes any other enum value.
create type "MatchStatus" as enum ('unmatched');
create type "SupplierProductStatus" as enum ('active');

create table "SupplierProduct" (
  id text primary key,
  "supplierId" text not null,
  "masterProductId" text null,
  "supplierStyleCode" text not null,
  "supplierBrandName" text not null,
  "supplierProductName" text not null,
  "rawPayload" jsonb not null,
  "matchStatus" "MatchStatus" not null default 'unmatched',
  "matchConfidence" double precision null,
  "lastSyncedAt" timestamp not null,
  status "SupplierProductStatus" not null default 'active'
);
