"use client";

import { useMemo, useState } from "react";
import { X } from "@phosphor-icons/react/dist/ssr";
import { OptionCardGrid, type OptionCardGridItem } from "@/components/products/OptionCardGrid";
import { parseSizeIn } from "@/lib/houseProducts/wallArtsCatalog";

/** Round 5 Phase 4 (journeys 4/5: "canvas resizing AFTER uploading photography" / "canvas
 *  orientation AFTER placing artwork"): CanvasOptionsEditor.tsx deliberately keeps size out of
 *  scope ("go back to the product page for a different size") because that would mean starting a
 *  brand-new DesignProject from scratch, abandoning any photo already placed -- CanvasPrintConfigurator.tsx
 *  always POSTs a fresh project with no way to resume one. This is the real in-Studio alternative:
 *  changing size/orientation here keeps the SAME project, and the caller (StudioClient.tsx)
 *  refits every existing object's normalized bounds to the new box non-destructively
 *  (refitNormalizedBoundsForBoxResize in printAreas.ts -- preserves real physical size and aspect
 *  ratio, only ever shrinks, never stretches) before saving. */
export function CanvasResizeEditor({
  sizes,
  currentSizeLabel,
  currentOrientation,
  objectCount,
  saving,
  error,
  onSave,
  onClose,
}: {
  sizes: string[];
  currentSizeLabel: string;
  currentOrientation: "portrait" | "landscape";
  /** How many real design elements exist on the canvas face right now -- shown so the customer
   *  knows exactly what this will touch, not a vague "your design" warning. */
  objectCount: number;
  saving: boolean;
  error: string | null;
  onSave: (next: { sizeLabel: string; orientation: "portrait" | "landscape" }) => void;
  onClose: () => void;
}) {
  const [sizeLabel, setSizeLabel] = useState(currentSizeLabel);
  const [orientation, setOrientation] = useState(currentOrientation);
  const isSquare = useMemo(() => {
    const { widthIn, heightIn } = parseSizeIn(sizeLabel);
    return widthIn === heightIn;
  }, [sizeLabel]);
  const dirty = sizeLabel !== currentSizeLabel || orientation !== currentOrientation;
  const sizeOptions: OptionCardGridItem[] = sizes.map((s) => ({ value: s, label: s }));

  return (
    <div
      className="fixed inset-0 z-30 flex items-end justify-center bg-ink-950/30 lg:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Change canvas size"
    >
      <div className="w-full max-w-md rounded-t-3xl border border-sand bg-white p-5 shadow-2xl lg:rounded-3xl">
        <div className="mb-1 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-ink-900">Canvas size</h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded-full p-1.5 text-ink-900/60 transition-colors hover:bg-canvas"
          >
            <X className="size-4" weight="bold" />
          </button>
        </div>
        <p className="mb-4 text-xs text-ink-900/70">
          {objectCount > 0
            ? `Your ${objectCount === 1 ? "photo" : `${objectCount} design elements`} will be resized to fit the new canvas — we'll never stretch or crop it, only shrink it if needed, and always keep it centered.`
            : "Pick a new size — nothing's been placed yet, so there's nothing to resize."}
        </p>

        <div className="mb-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-900/70">Size</p>
          <OptionCardGrid options={sizeOptions} selected={sizeLabel} onSelect={setSizeLabel} />
        </div>

        {!isSquare && (
          <div className="mb-5">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-900/70">Orientation</p>
            <div className="flex gap-2">
              {(["portrait", "landscape"] as const).map((o) => (
                <button
                  key={o}
                  type="button"
                  onClick={() => setOrientation(o)}
                  aria-pressed={orientation === o}
                  className={`flex-1 rounded-xl border px-4 py-2.5 text-sm font-medium capitalize transition-colors ${
                    orientation === o ? "border-orange bg-orange/10 text-ink-950" : "border-sand bg-white text-ink-900"
                  }`}
                >
                  {o}
                </button>
              ))}
            </div>
          </div>
        )}

        {error && <p className="mb-3 text-xs font-medium text-crimson">{error}</p>}

        <button
          type="button"
          disabled={!dirty || saving}
          onClick={() => onSave({ sizeLabel, orientation })}
          className="w-full rounded-full bg-maple-gradient px-4 py-2.5 text-sm font-semibold text-ink-950 transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
        >
          {saving ? "Saving…" : "Save changes"}
        </button>
      </div>
    </div>
  );
}
