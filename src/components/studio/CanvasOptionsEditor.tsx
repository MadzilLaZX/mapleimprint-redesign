"use client";

import { useState } from "react";
import { X } from "@phosphor-icons/react/dist/ssr";
import { OptionCardGrid, type OptionCardGridItem } from "@/components/products/OptionCardGrid";

/** Round 4B Phase 4, priority 8 (non-destructive configuration changes): before this, changing a
 *  canvas print's depth or frame meant abandoning the Studio session and starting a brand-new one
 *  from the product page, which did NOT carry forward any artwork already placed. Depth/frame are
 *  purely cosmetic labels with zero effect on the print area's real dimensions (unlike size, which
 *  is deliberately excluded here -- see splitCanvasColourName's comment), so this only ever PATCHes
 *  `colourName`, never touching `sides`/objects at all -- genuinely non-destructive. */
export function CanvasOptionsEditor({
  depths,
  frames,
  currentDepth,
  currentFrame,
  saving,
  error,
  onSave,
  onClose,
}: {
  depths: string[];
  frames: string[];
  currentDepth: string;
  currentFrame: string;
  saving: boolean;
  error: string | null;
  onSave: (next: { depth: string; frame: string }) => void;
  onClose: () => void;
}) {
  const [depth, setDepth] = useState(currentDepth);
  const [frame, setFrame] = useState(currentFrame);
  const depthOptions: OptionCardGridItem[] = depths.map((d) => ({ value: d, label: d }));
  const frameOptions: OptionCardGridItem[] = frames.map((f) => ({ value: f, label: f }));
  const dirty = depth !== currentDepth || frame !== currentFrame;

  return (
    <div
      className="fixed inset-0 z-30 flex items-end justify-center bg-ink-950/30 lg:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Edit canvas depth and frame"
    >
      <div className="w-full max-w-md rounded-t-3xl border border-sand bg-white p-5 shadow-2xl lg:rounded-3xl">
        <div className="mb-1 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-ink-900">Canvas depth &amp; frame</h2>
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
          Your artwork stays exactly as you placed it. Size can&apos;t be changed here since it
          changes the print area — go back to the product page for a different size.
        </p>

        {depthOptions.length > 0 && (
          <div className="mb-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-900/70">Canvas depth</p>
            <OptionCardGrid options={depthOptions} selected={depth} onSelect={setDepth} />
          </div>
        )}
        {frameOptions.length > 0 && (
          <div className="mb-5">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-900/70">Frame</p>
            <OptionCardGrid options={frameOptions} selected={frame} onSelect={setFrame} />
          </div>
        )}

        {error && <p className="mb-3 text-xs font-medium text-crimson">{error}</p>}

        <button
          type="button"
          disabled={!dirty || saving}
          onClick={() => onSave({ depth, frame })}
          className="w-full rounded-full bg-maple-gradient px-4 py-2.5 text-sm font-semibold text-ink-950 transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
        >
          {saving ? "Saving…" : "Save changes"}
        </button>
      </div>
    </div>
  );
}
