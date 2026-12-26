"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { SpinnerGap } from "@phosphor-icons/react/dist/ssr";
import { getOrCreateClientSessionToken } from "@/lib/studio/session";
import type { CatalogueProduct } from "@/lib/products";
import { friendlyErrorMessage } from "@/lib/friendlyErrorMessage";
import { CustomizeFailurePanel } from "@/components/studio/CustomizeFailurePanel";
import {
  parseCustomerInputs,
  engravingAnswersSessionKey,
  type EngravingField,
  type EngravingAnswer,
} from "@/lib/studio/engravingPersonalization";
import { calculateEngravingTotalCents } from "@/lib/studio/engravingCustomization";

const FIELD_PLACEHOLDER: Partial<Record<EngravingField["kind"], string>> = {
  "font-picker": "e.g. Script, Block, Modern",
  "shape-picker": "e.g. Round, Heart, Rectangle",
  "colour-picker": "e.g. Natural wood, Black, Gold",
  url: "https://",
};

function EngravingFieldInput({
  field,
  value,
  onChange,
  onFile,
}: {
  field: EngravingField;
  value: string;
  onChange: (v: string) => void;
  onFile: (file: File | null) => void;
}) {
  const id = `engraving-field-${field.key}`;
  if (field.kind === "logo-upload") {
    return (
      <div>
        <label htmlFor={id} className="text-xs font-semibold uppercase tracking-wide text-ink-900/70">
          {field.label}
        </label>
        <input
          id={id}
          type="file"
          accept="image/*"
          onChange={(e) => onFile(e.target.files?.[0] ?? null)}
          className="mt-2 w-full rounded-xl border border-sand bg-white px-4 py-3 text-sm text-ink-900 file:mr-3 file:rounded-full file:border-0 file:bg-sand file:px-3 file:py-1.5 file:text-xs file:font-semibold"
        />
        {value && <p className="mt-1 text-xs text-muted">Logo attached.</p>}
      </div>
    );
  }
  if (field.kind === "textarea") {
    return (
      <div>
        <label htmlFor={id} className="text-xs font-semibold uppercase tracking-wide text-ink-900/70">
          {field.label}
        </label>
        <textarea
          id={id}
          rows={4}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="mt-2 w-full rounded-xl border border-sand bg-white px-4 py-3 text-sm text-ink-900 focus:border-orange focus:outline-none focus:ring-2 focus:ring-orange/20"
        />
      </div>
    );
  }
  return (
    <div>
      <label htmlFor={id} className="text-xs font-semibold uppercase tracking-wide text-ink-900/70">
        {field.label}
        {field.maxLength ? ` (max ${field.maxLength} characters)` : ""}
      </label>
      <input
        id={id}
        type={field.kind === "url" ? "url" : "text"}
        value={value}
        maxLength={field.maxLength}
        placeholder={FIELD_PLACEHOLDER[field.kind]}
        onChange={(e) => onChange(e.target.value)}
        className="mt-2 w-full rounded-xl border border-sand bg-white px-4 py-3 text-sm text-ink-900 focus:border-orange focus:outline-none focus:ring-2 focus:ring-orange/20"
      />
    </div>
  );
}

/** Round 4 Phase 12: a personalization FORM, not a freeform Konva editor -- every one of these 28
 *  products is "Flat single-side layout" per its own engravingTemplateMeta (a template-driven
 *  fill-in-the-blanks experience, not open design), parsed generically from the real
 *  customerInputs spec string (engravingPersonalization.ts). Unlike CanvasPrintConfigurator,
 *  startingPrice IS a real, owner-set, all-in flat retail price for the finished personalized item
 *  (see engravingCatalogDraft.ts's header) -- so this goes straight to checkout, never a quote.
 *  Currently unreachable by any real customer: resolveProductCapability() only routes here for
 *  houseProductKind "engraving", and every one of those 28 products is status: "draft" (gated at
 *  the product page, the /api/studio POST route, and priceCartItem.ts independently). */
export function EngravingConfigurator({ product }: { product: CatalogueProduct }) {
  const router = useRouter();
  const meta = product.engravingTemplateMeta;
  const fields = useMemo(() => (meta ? parseCustomerInputs(meta.customerInputs) : []), [meta]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [quantity, setQuantity] = useState(1);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const price = typeof product.startingPrice === "number" ? product.startingPrice : null;
  const totalCents = price !== null ? calculateEngravingTotalCents(price, quantity) : null;
  const missingRequired = fields.some((f) => !values[f.key]?.trim());

  function setValue(key: string, v: string) {
    setValues((prev) => ({ ...prev, [key]: v }));
  }

  function handleFileChange(key: string, file: File | null) {
    if (!file) {
      setValue(key, "");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setValue(key, typeof reader.result === "string" ? reader.result : "");
    reader.readAsDataURL(file);
  }

  async function handleDesign() {
    if (starting || price === null) return;
    setStarting(true);
    setError(null);
    try {
      getOrCreateClientSessionToken();
      const res = await fetch("/api/studio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          productSlug: product.slug,
          categorySlug: product.categorySlug,
          subcategorySlug: product.subcategorySlug,
          productName: product.name,
          brandName: product.brandName,
          colourName: "Personalized",
          sizeBreakdown: [{ size: "Personalized", qty: quantity }],
          totalQuantity: quantity,
          // A real, display-only snapshot -- priceCartItem.ts never trusts this at checkout for
          // houseProductKind "engraving", it always recomputes from the catalogue's own
          // startingPrice x quantity (see that file's own comment on this branch).
          pricingSnapshot: {
            unitBasePrice: price,
            designFee: 0,
            chartFirstLocationCost: 0,
            chartAdditionalLocationCost: 0,
            quantity,
            total: calculateEngravingTotalCents(price, quantity) / 100,
            printRuleVersion: product.printRuleVersion ?? "house-v1",
          },
          mockupImages: {},
          sides: [{ type: "engraving-face" }],
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Couldn't start your design.");

      // Handed off via sessionStorage, read once by StudioClient on this project's first load
      // (same one-time-consumption pattern CartProvider's QUOTE_PREFILL_KEY uses) -- /api/studio
      // only accepts {type, widthIn, heightIn} per side, no initial objects, so the actual text/
      // logo objects get created client-side once Studio opens.
      const answers: EngravingAnswer[] = fields.map((f) => ({
        key: f.key,
        label: f.label,
        kind: f.kind,
        value: values[f.key] ?? "",
      }));
      window.sessionStorage.setItem(engravingAnswersSessionKey(data.id), JSON.stringify(answers));

      router.push(`/studio/${data.id}`);
    } catch (err) {
      setError(friendlyErrorMessage(err, "Couldn't start your design. Please try again."));
      setStarting(false);
    }
  }

  if (!meta) return null;

  return (
    <div>
      <div className="rounded-2xl bg-white p-4">
        <p className="text-sm text-ink-900/80">{meta.zoneInstructions}</p>
        <p className="mt-2 text-xs text-muted">
          {meta.templateStatus} — our team confirms the exact placement and legibility before production.
        </p>
      </div>

      <div className="mt-4 space-y-4">
        {fields.map((field) => (
          <EngravingFieldInput
            key={field.key}
            field={field}
            value={values[field.key] ?? ""}
            onChange={(v) => setValue(field.key, v)}
            onFile={(file) => handleFileChange(field.key, file)}
          />
        ))}
      </div>

      <div className="mt-4">
        <label htmlFor="engraving-qty" className="text-xs font-semibold uppercase tracking-wide text-ink-900/70">
          Quantity
        </label>
        <input
          id="engraving-qty"
          type="number"
          min={1}
          step={1}
          value={quantity}
          onChange={(e) => setQuantity(Math.max(1, Math.round(Number(e.target.value) || 1)))}
          className="mt-2 w-full rounded-xl border border-sand bg-white px-4 py-3 text-sm text-ink-900 focus:border-orange focus:outline-none focus:ring-2 focus:ring-orange/20"
        />
      </div>

      {totalCents !== null && (
        <div className="mt-6 rounded-2xl bg-white p-4">
          <p className="text-sm font-semibold text-ink-950">${(totalCents / 100).toFixed(2)} total</p>
          <p className="text-xs text-muted">
            ${price!.toFixed(2)} each × {quantity}
          </p>
        </div>
      )}

      {error && <CustomizeFailurePanel message={error} onRetry={handleDesign} quoteSummary={product.name} />}

      <button
        type="button"
        onClick={handleDesign}
        disabled={starting || missingRequired || price === null}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-maple-gradient px-6 py-3.5 text-sm font-semibold text-ink-950 transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
      >
        {starting ? <SpinnerGap className="size-4 animate-spin" weight="bold" /> : "Personalize & Preview →"}
      </button>
    </div>
  );
}
