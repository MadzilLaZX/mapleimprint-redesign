"use client";

import { ArrowLeft, ArrowsOutSimple, ArrowUUpLeft, ArrowUUpRight, Eye, Lock, PencilSimple, SpinnerGap, WarningCircle } from "@phosphor-icons/react/dist/ssr";

/** Section 3. PREVIEW and REVIEW are deliberately two different buttons/destinations — Preview
 *  answers "what will this look like," Review is the order-approval step. Never combine them.
 *  Fixed ~56-64px tall (py-3 + text/icon sizing below), `shrink-0` set by the caller so it never
 *  gets compressed by the flex column it sits in. */
export function TopBar({
  onBack,
  backPending,
  productName,
  colourName,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  saveStatus,
  isLocked,
  priceTotal,
  canPreview,
  onPreview,
  onReview,
  onEditOptions,
  onEditSize,
}: {
  onBack: () => void;
  backPending: boolean;
  productName: string;
  colourName: string;
  /** Round 4B Phase 4, priority 8: only passed for a canvas project (the one family with
   *  real, purely cosmetic depth/frame options to change post-session-start) -- renders a small
   *  edit affordance next to colourName instead of leaving it as plain, unchangeable text. */
  onEditOptions?: () => void;
  /** Round 5 Phase 4 (journeys 4/5): only passed for an unlocked canvas project -- opens
   *  CanvasResizeEditor, which (unlike onEditOptions above) genuinely changes the print area's
   *  physical dimensions and refits existing artwork to match. */
  onEditSize?: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  saveStatus: "idle" | "saving" | "saved" | "error";
  /** True once this design has been ordered (DesignProject.status === "ordered") -- takes over
   *  the saveStatus indicator entirely. Before this, reopening an ordered design and making any
   *  edit (even an accidental drag) hit the server's 409 and showed "Couldn't save — retrying,"
   *  which is actively wrong: the save is never retried (see StudioClient.tsx's saveNow), and the
   *  real reason isn't a transient failure at all, it's that the design is finalized. */
  isLocked: boolean;
  priceTotal: number | null;
  canPreview: boolean;
  onPreview: () => void;
  onReview: () => void;
}) {
  return (
    <header className="flex items-center justify-between gap-3 border-b border-sand bg-white px-4 py-3 lg:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          disabled={backPending}
          aria-label="Back to product page"
          className="flex shrink-0 items-center gap-1.5 rounded-full border border-sand px-2.5 py-1.5 text-xs font-semibold text-ink-900 transition-colors hover:border-ink-950/25 disabled:cursor-wait disabled:opacity-60 sm:px-3"
        >
          {backPending ? <SpinnerGap className="size-3.5 animate-spin" weight="bold" /> : <ArrowLeft className="size-3.5" weight="bold" />}
          {/* Hidden below sm, same reasoning and aria-label pattern as the Preview button below:
              found via the Phase 10 visual sweep that at 375px this label plus the always-visible
              Undo/Redo/Preview/Review controls left the flexible productName/colourName block
              (min-w-0 below) with almost no width at all -- it rendered as a single truncated
              character ("1…"/"T…"), not a real product name. Freeing this ~50px is what actually
              fixes that, since productName is the more important thing to show on a phone. */}
          <span className="hidden sm:inline" aria-hidden="true">Product</span>
        </button>
        <div className="min-w-0">
          <p className="truncate font-display text-sm font-semibold text-ink-900">{productName}</p>
          <div className="flex items-center gap-1">
            <p className="truncate text-xs text-muted">{colourName}</p>
            {onEditOptions && (
              <button
                type="button"
                aria-label="Edit canvas depth and frame"
                onClick={onEditOptions}
                className="shrink-0 rounded-full p-1 text-ink-900/50 transition-colors hover:bg-canvas hover:text-ink-900"
              >
                <PencilSimple className="size-3" weight="bold" />
              </button>
            )}
            {onEditSize && (
              <button
                type="button"
                aria-label="Change canvas size"
                onClick={onEditSize}
                className="shrink-0 rounded-full p-1 text-ink-900/50 transition-colors hover:bg-canvas hover:text-ink-900"
              >
                <ArrowsOutSimple className="size-3" weight="bold" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Previously hidden entirely below the sm breakpoint (~640px, i.e. every phone) -- there was
          no way to undo/redo on mobile at all except a physical-keyboard shortcut, and a save
          failure that exhausted its retries produced zero visible indication on mobile either.
          Undo/Redo are now always visible (compact icon-only, same as before); the error state is
          now always visible too, since a silently-failed autosave is a real data-loss risk --
          "Saving…"/"Saved ✓" stay desktop-only (cosmetic, not safety-critical). */}
      <div className="flex items-center gap-1 sm:gap-2">
        <button
          type="button"
          aria-label="Undo"
          disabled={!canUndo}
          onClick={onUndo}
          className="rounded-full p-2 text-ink-900 transition-colors hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-30"
        >
          <ArrowUUpLeft className="size-4" weight="bold" />
        </button>
        <button
          type="button"
          aria-label="Redo"
          disabled={!canRedo}
          onClick={onRedo}
          className="rounded-full p-2 text-ink-900 transition-colors hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-30"
        >
          <ArrowUUpRight className="size-4" weight="bold" />
        </button>
        {isLocked ? (
          <span role="status" aria-live="polite" className="flex items-center gap-1 text-xs font-semibold text-ink-900/70">
            <Lock className="size-3.5 shrink-0" weight="bold" />
            <span className="hidden sm:inline">Ordered — design locked</span>
          </span>
        ) : saveStatus === "error" ? (
          <span role="status" aria-live="polite" className="flex items-center gap-1 text-xs font-semibold text-crimson">
            <WarningCircle className="size-3.5 shrink-0" weight="bold" />
            <span className="hidden sm:inline">Couldn&apos;t save — retrying</span>
          </span>
        ) : (
          <span role="status" aria-live="polite" className="hidden w-24 text-xs text-muted sm:inline-block">
            {saveStatus === "saving" && (
              <span className="flex items-center gap-1">
                <SpinnerGap className="size-3 animate-spin" weight="bold" /> Saving…
              </span>
            )}
            {saveStatus === "saved" && "Saved ✓"}
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        {priceTotal !== null && (
          <p className="hidden font-display text-sm font-semibold text-ink-900 sm:block">${priceTotal.toFixed(2)}</p>
        )}
        <button
          type="button"
          aria-label="Preview"
          disabled={!canPreview}
          onClick={onPreview}
          className="flex items-center gap-1.5 rounded-full border border-ink-950/20 px-3.5 py-2 text-sm font-semibold text-ink-900 transition-colors hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Eye className="size-4" weight="bold" />
          {/* aria-label on the button itself (above) carries the real accessible name on every
              viewport -- found this round via a real, double-scan-confirmed axe violation: below
              the sm breakpoint this text is hidden and the Eye icon has no name of its own, so
              the button had NO accessible name at all on mobile (confirmed via the real
              accessibility-tree snapshot: "button [disabled]", no label). */}
          <span className="hidden sm:inline" aria-hidden="true">Preview</span>
        </button>
        <button
          type="button"
          disabled={!canPreview}
          onClick={onReview}
          className="rounded-full bg-maple-gradient px-4 py-2 text-sm font-semibold text-ink-950 transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
        >
          Review
        </button>
      </div>
    </header>
  );
}
