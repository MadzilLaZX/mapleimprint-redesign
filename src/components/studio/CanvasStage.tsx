"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Stage, Layer, Image as KonvaImage, Rect, Circle, Ellipse, Line, Arrow, Star, RegularPolygon, Path, Text as KonvaText, Group, Transformer, Label, Tag } from "react-konva";
import useImage from "use-image";
import type Konva from "konva";
import { cn } from "@/lib/cn";
import { CANVAS_NATURAL_WIDTH, CANVAS_NATURAL_HEIGHT, PLACEMENT_GEOMETRY, PRINT_AREAS, bannerPlacementGeometry } from "@/lib/studio/printAreas";
import { layoutCurvedText } from "@/lib/studio/curvedText";
import { localPointToStage } from "@/lib/studio/localCoordinates";
import type { DesignObjectRecord, DesignSideType } from "@/lib/studio/types";
import { useFontReady } from "@/lib/studio/fontLoader";
import { normalizeFontFamilyCss } from "@/lib/studio/fontRegistry";
import { STUDIO_MODE_BADGE, type StudioMode } from "@/lib/studio/studioModes";
import { MIN_ZOOM, MAX_ZOOM } from "@/components/studio/shell/ZoomControls";

// All object/print-area math below is done in this fixed "design space" — box coordinates,
// object x/y/width/height are all computed against these constants, never against the container's
// actual measured size. Responsiveness is handled entirely by Konva's own `scale` prop on <Stage>
// (see renderScale below), which shrinks the rendered output — and, critically, the canvas's own
// pixel buffer — to fit the container, rather than a CSS width:100% trick.
const NATURAL_WIDTH = CANVAS_NATURAL_WIDTH;
const NATURAL_HEIGHT = CANVAS_NATURAL_HEIGHT;

// Screen-pixel snap catch radius for the smart alignment guides — divided by the live render scale
// before comparing against LOCAL (box-space) coordinates, which is what keeps the snap feeling the
// same size on screen whether the canvas is zoomed to 50% or 200% (STUDIO V3 brief, "snap threshold
// must scale with zoom") rather than a fixed number of design-space units that would feel twice as
// grabby at 200% as at 100%.
const SNAP_CATCH_PX = 7;
const GUIDE_COLOR = "#ff6a00";

/** One location's worth of objects to render into a shared canvas. Multiple layers sharing the
 *  same GarmentView (see garmentViews.ts) are passed together so, e.g., Left Chest artwork stays
 *  visible while Front is being edited — STUDIO V3 brief Section 8. Exactly one layer should be
 *  `active` in an editable (non-readOnly) canvas; Review/Preview canvases pass every layer with
 *  `active: false` since nothing is ever editable there regardless. */
export interface CanvasLayerSpec {
  location: DesignSideType;
  objects: DesignObjectRecord[];
  active: boolean;
  /** Only set (and only meaningful) for "banner-face" — its real dimensions vary per order, so the
   *  fixed PLACEMENT_GEOMETRY table can't represent it; see bannerPlacementGeometry(). */
  printAreaOverrideIn?: { widthIn: number; heightIn: number };
}

function useHtmlImage(url: string | null) {
  const [img] = useImage(url ?? "", "anonymous");
  return url ? img : undefined;
}

function useResponsiveScale(fitHeight: boolean) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);
  // Tracked alongside scale (not derived from it) so pinch-zoom/pan clamping below has the real
  // container box to clamp against -- scale alone can't tell "how much room is there" once zoom
  // pushes content past 100%.
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      setContainerSize({ width: rect.width, height: rect.height });
      const widthScale = rect.width / NATURAL_WIDTH;
      if (!fitHeight) {
        setScale(Math.min(1, widthScale));
        return;
      }
      const heightScale = rect.height / NATURAL_HEIGHT;
      setScale(Math.min(1, widthScale, heightScale));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [fitHeight]);

  return { containerRef, scale, containerSize };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function touchDistance(a: Touch, b: Touch): number {
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

function touchMidpoint(a: Touch, b: Touch): { x: number; y: number } {
  return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
}

/** Active touch gesture on the canvas -- "pan" (one finger on empty canvas background, never on
 *  a design object, which keeps Konva's own node-drag handling the only thing that can move
 *  artwork) or "pinch" (two fingers, zooms and pans together, overriding whatever the first
 *  finger landed on since a two-finger touch always means "move the viewport," never "move this
 *  object"). Kept as a plain ref rather than state -- it's mutated every touchmove and must never
 *  itself trigger a re-render. */
type TouchGesture =
  | { mode: "pan"; startClientX: number; startClientY: number; startPan: { x: number; y: number } }
  | { mode: "pinch"; startDist: number; startZoom: number; startMid: { x: number; y: number }; startPan: { x: number; y: number } };

/**
 * The garment/product reference photo, rendered as a PLAIN HTML <img> positioned behind the
 * (transparent) Konva <Stage>, never as a Konva-managed image inside the canvas itself.
 *
 * WHY: this was previously a Konva <Image> loaded via useImage(url, "anonymous") — a MOCKUP BUG
 * ROOT CAUSE found and fixed this round. Setting crossOrigin="anonymous" (required for Konva to
 * later read canvas pixels, e.g. for export) turns a normal image request into a CORS request that
 * the browser refuses to even LOAD if the remote host doesn't return a matching
 * Access-Control-Allow-Origin header — confirmed directly: S&S Activewear's CDN
 * (cdn.ssactivewear.com, hosting this exact ALLPRO product's photos) returns a flat 403 to a bare
 * request with no CORS headers at all, and even hosts that DO support CORS (confirmed: SanMar's
 * media.sanmarcanada.com returns Access-Control-Allow-Origin only when an Origin header is
 * present) add a real failure mode a plain <img> never has. A plain, non-crossOrigin <img> tag has
 * no such restriction — the browser displays ANY image it can fetch, regardless of CORS headers,
 * which is exactly how the product detail page (next/image, unoptimized, no crossOrigin) already
 * displays the same photo successfully. The only reason the garment was ever inside the Konva
 * canvas was visual convenience; nothing in this codebase calls stage.toDataURL() or otherwise
 * reads canvas pixels (confirmed by search — production export is a fully separate,
 * server-side renderDesignForExport() that draws DesignObjectRecord[] directly via @napi-rs/canvas
 * and never touches the mockup photo at all), so moving the photo out of Konva has zero export-
 * side-effect — and, as a direct bonus, makes it structurally impossible for the garment to ever
 * end up baked into a production print file, since it never shares a pixel buffer with the
 * artwork layer in the first place.
 *
 * Surfaces real loading/error/retry states (never a silently-blank canvas standing in for a
 * successfully loaded product) — a failed load shows a clear message and a Retry button that
 * forces a fresh request via a cache-busting query param.
 *
 * TWO DISTINCT FAILURE SIGNALS, not just `onError` — confirmed necessary by testing against this
 * exact CDN block: a request a browser's Opaque Response Blocking (ORB) intercepts (because the
 * blocked response's Content-Type, e.g. "text/plain" for a 403 page, doesn't match what an <img>
 * expects) can report `complete: true` on the element WITHOUT ever firing either `load` or `error`
 * — relying on `onError` alone left this stuck on "loading" forever, the exact silent-blank
 * failure mode this component exists to prevent. Fixed two ways: (1) `onLoad` itself verifies
 * `naturalWidth > 0` before accepting the load as real — a 0×0 "loaded" image is treated as a
 * failure, not a success; (2) a bounded timeout independently marks the load "failed" if neither
 * event has resolved it in time, so an ORB-blocked (or otherwise silently-stuck) request can never
 * hang the canvas indefinitely either.
 */
const MOCKUP_LOAD_TIMEOUT_MS = 8000;

function MockupImageLayer({ url, onStatusChange }: { url: string | null; onStatusChange?: (status: "idle" | "loading" | "loaded" | "failed") => void }) {
  const [retryCount, setRetryCount] = useState(0);
  const [status, setStatus] = useState<"idle" | "loading" | "loaded" | "failed">(url ? "loading" : "idle");
  // The URL this component has actually RESOLVED a status for (set by onLoad/onError below), not
  // merely the url it last started loading -- confirmed live-browser bug this round: `loadedUrl`
  // was previously only ever written by the derived-state guard itself, never by onLoad/onError,
  // so a perfectly successful load (confirmed: 200 OK, ~150ms, naturalWidth>0, DOM img.complete
  // true) still showed "We couldn't load the product photo." + Retry. Sequence: onLoad sets
  // status "loaded" -> re-render runs this guard -> `effectiveUrl !== loadedUrl` is STILL true
  // (loadedUrl was never updated) -> guard stomps status straight back to "loading" -> the browser
  // never re-fires onLoad for an unchanged <img src> that's already loaded -> nothing moves status
  // again until MOCKUP_LOAD_TIMEOUT_MS elapses and the timeout flips it to "failed" -- a FALSE
  // failure on an image that loaded fine and has been sitting in the DOM the whole time, invisible
  // behind the error overlay. Updating `loadedUrl` from the resolution handlers themselves closes
  // this gap: the guard below only fires again once the URL *actually* changes (new colour/
  // location, or a genuine Retry), never immediately after its own successful resolution.
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);

  // Re-enters "loading" whenever the URL itself changes (switching colour/location) or a retry is
  // requested for the SAME url (cache-busted below) -- never stays stuck on a stale status.
  const effectiveUrl = url && retryCount > 0 ? `${url}${url.includes("?") ? "&" : "?"}mi-retry=${retryCount}` : url;
  if (effectiveUrl !== loadedUrl && status !== "loading") {
    // Derived-state-from-props pattern already used elsewhere in this file (lastPanBounds, etc.)
    setStatus(url ? "loading" : "idle");
    setLoadedUrl(effectiveUrl);
  }

  // Reports every status transition to the caller -- ReviewPanel uses this to gate the Approve
  // button on a genuine load failure (not just "no photo for this location by design," which is
  // the idle/placementPreview case and never blocks anything). A plain effect, not folded into the
  // setStatus call sites above, so every status change is reported exactly once regardless of
  // which branch set it.
  useEffect(() => {
    onStatusChange?.(status);
  }, [status, onStatusChange]);

  useEffect(() => {
    if (status !== "loading") return;
    const timer = window.setTimeout(() => {
      // Functional update + still-loading guard: only fires if nothing has already resolved this
      // exact load (onLoad/onError may have already fired by the time this timer elapses).
      setStatus((s) => (s === "loading" ? "failed" : s));
    }, MOCKUP_LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [status, effectiveUrl]);

  if (!url) return null;

  return (
    // z-10 only once `status === "failed"` -- the Konva <Stage> below is a sibling absolutely
    // positioned over this whole area (so artwork stays draggable/interactive everywhere) with no
    // z-index of its own, so it painted on top purely by DOM order -- confirmed directly via a
    // real Playwright click: the Retry button was genuinely visible yet completely unclickable,
    // Konva's canvas silently ate the pointer event first. Deliberately NOT raised any higher
    // than this: on a mobile viewport the Studio shell's own tool dock (ToolRail/SecondaryPanel,
    // z-20) is SUPPOSED to cover the lower portion of the canvas while a tool panel is genuinely
    // open (the same bottom-sheet-over-content pattern as any mobile drawer) -- a customer closes
    // the panel to reach Retry underneath, exactly like reaching anything else behind an open
    // bottom sheet; that's correct, not a bug, and this fix must not fight it. Only raised during
    // the failed state specifically, never unconditionally, so the Stage/artwork interaction
    // underneath is never fought over while the photo itself is loading or showing.
    <div className={cn("absolute inset-0", status === "failed" && "z-10")}>
      {/* eslint-disable-next-line @next/next/no-img-element -- deliberately a plain <img>, not
          next/image: this needs zero crossOrigin/optimization behavior, just the most reliable
          possible load of an already-approved supplier/product photo. See this component's own
          header for why. */}
      <img
        src={effectiveUrl ?? undefined}
        alt=""
        className="h-full w-full object-cover"
        draggable={false}
        onLoad={(e) => {
          setStatus(e.currentTarget.naturalWidth > 0 ? "loaded" : "failed");
          setLoadedUrl(effectiveUrl);
        }}
        onError={() => {
          setStatus("failed");
          setLoadedUrl(effectiveUrl);
        }}
      />
      {status === "loading" && (
        <div className="absolute inset-0 flex items-center justify-center bg-canvas">
          <div className="size-6 animate-spin rounded-full border-2 border-ink-900/20 border-t-ink-900/60" aria-label="Loading product photo" />
        </div>
      )}
      {status === "failed" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-canvas px-6 text-center">
          <p className="text-sm font-medium text-ink-900/70">We couldn&apos;t load the product photo.</p>
          <p className="text-xs text-muted">Your artwork and print area are unaffected.</p>
          <button
            type="button"
            onClick={() => setRetryCount((c) => c + 1)}
            className="mt-1 rounded-full border border-sand bg-white px-4 py-1.5 text-xs font-semibold text-ink-900 transition-colors hover:border-ink-950/25"
          >
            Retry
          </button>
        </div>
      )}
    </div>
  );
}

/** Full-bounding-box hit test regardless of pixel alpha — Konva's default image hit detection
 *  draws the actual image (with transparency) onto its offscreen hit canvas, so a transparent PNG's
 *  see-through margins silently fail to register clicks/taps. That's a real, separate bug from the
 *  late-mounting one below: even once selectable, a logo with lots of transparent padding would
 *  still need a click on an opaque pixel. STUDIO V3 brief, "Transparent images... do not require
 *  clicking an opaque pixel." */
function fullRectHitFunc(context: Konva.Context, shape: Konva.Shape) {
  context.beginPath();
  context.rect(0, 0, shape.width(), shape.height());
  context.closePath();
  context.fillStrokeShape(shape);
}

function DesignImageNode({
  obj,
  box,
  interactive,
  onSelect,
  onCommit,
  onDragMove,
  onDragEnd,
  nodeRef,
  onClickSwitch,
  onMounted,
}: {
  obj: DesignObjectRecord;
  box: { x: number; y: number; width: number; height: number };
  interactive: boolean;
  onSelect: () => void;
  onCommit: (patch: Partial<DesignObjectRecord>) => void;
  onDragMove: (topLeftX: number, topLeftY: number, width: number, height: number) => { x: number; y: number };
  onDragEnd: () => void;
  nodeRef: (node: Konva.Image | null) => void;
  onClickSwitch?: () => void;
  /** Fires once this object's underlying <img> finishes loading and its Konva node has actually
   *  mounted (see the effect below) — CanvasStage uses this to re-run its Transformer-attach
   *  effect, which is what makes a freshly-uploaded image immediately selectable instead of
   *  needing a drag first (its Konva node doesn't exist at all until the async image resolves). */
  onMounted?: () => void;
}) {
  const img = useHtmlImage(obj.assetUrl);
  // Effects are the sanctioned place to react to a ref/DOM-adjacent event — by the time this runs,
  // the `ref` callback above has already fired in this same commit (React commits refs before
  // effects), so nodeRefs already has this node; this only needs to ask the parent to re-check.
  useEffect(() => {
    if (img) onMounted?.();
  }, [img, onMounted]);
  if (!img) return null;

  const width = obj.normalizedWidth * box.width;
  const height = obj.normalizedHeight * box.height;
  // Flip is baked into scaleX/scaleY (-1/1) rather than a separate transform, so it composes with
  // Konva's own Transformer resize without a second transform layer. Flipping a top-left-anchored
  // rect via negative scale mirrors it to the OTHER side of the anchor point, so the anchor is
  // shifted by the full width/height first to keep the same visual bounding box.
  const x = box.x + obj.normalizedX * box.width + (obj.flipX ? width : 0);
  const y = box.y + obj.normalizedY * box.height + (obj.flipY ? height : 0);
  const baseScaleX = obj.flipX ? -1 : 1;
  const baseScaleY = obj.flipY ? -1 : 1;
  const crop =
    obj.cropWidth && obj.cropHeight
      ? {
          x: (obj.cropX ?? 0) * img.naturalWidth,
          y: (obj.cropY ?? 0) * img.naturalHeight,
          width: obj.cropWidth * img.naturalWidth,
          height: obj.cropHeight * img.naturalHeight,
        }
      : undefined;

  const clickHandler = interactive ? onSelect : onClickSwitch;

  return (
    <KonvaImage
      ref={nodeRef}
      image={img}
      crop={crop}
      x={x}
      y={y}
      width={width}
      height={height}
      scaleX={baseScaleX}
      scaleY={baseScaleY}
      rotation={obj.rotation}
      opacity={obj.opacity}
      draggable={interactive}
      hitFunc={fullRectHitFunc}
      onClick={clickHandler}
      onTap={clickHandler}
      onDragMove={
        interactive
          ? (e) => {
              const node = e.target;
              const snapped = onDragMove(node.x() - (obj.flipX ? width : 0), node.y() - (obj.flipY ? height : 0), width, height);
              node.x(snapped.x + (obj.flipX ? width : 0));
              node.y(snapped.y + (obj.flipY ? height : 0));
            }
          : undefined
      }
      onDragEnd={
        interactive
          ? (e) => {
              onDragEnd();
              onCommit({
                normalizedX: (e.target.x() - box.x - (obj.flipX ? width : 0)) / box.width,
                normalizedY: (e.target.y() - box.y - (obj.flipY ? height : 0)) / box.height,
              });
            }
          : undefined
      }
      onTransformEnd={
        interactive
          ? (e) => {
              const node = e.target;
              // Absolute value: the Transformer multiplies whatever scale was already there (-1 for a
              // flipped image) by the drag factor, so the raw sign no longer means "flipped" — flip
              // state is tracked separately in obj.flipX/Y and reapplied as this node's base scale on
              // the next render, never derived from the Transformer's own scale sign.
              const scaleX = Math.abs(node.scaleX());
              const scaleY = Math.abs(node.scaleY());
              node.scaleX(baseScaleX);
              node.scaleY(baseScaleY);
              const newWidth = node.width() * scaleX;
              const newHeight = node.height() * scaleY;
              onCommit({
                normalizedX: (node.x() - box.x - (obj.flipX ? newWidth : 0)) / box.width,
                normalizedY: (node.y() - box.y - (obj.flipY ? newHeight : 0)) / box.height,
                normalizedWidth: newWidth / box.width,
                normalizedHeight: newHeight / box.height,
                rotation: node.rotation(),
              });
            }
          : undefined
      }
    />
  );
}

function fontStyleFor(obj: DesignObjectRecord): string {
  const parts: string[] = [];
  if (obj.italic) parts.push("italic");
  if (obj.bold) parts.push("bold");
  return parts.length > 0 ? parts.join(" ") : "normal";
}

/** Display-only case transform (Text toolbar upgrade) — never touches obj.content itself, so
 *  switching textTransform back to "none" always restores exactly what the customer typed,
 *  including their own capitalization choices mid-word. */
function displayTextFor(obj: DesignObjectRecord): string {
  const raw = obj.content ?? "";
  switch (obj.textTransform) {
    case "uppercase":
      return raw.toUpperCase();
    case "lowercase":
      return raw.toLowerCase();
    case "title":
      return raw.replace(/\p{L}[\p{L}\p{M}'’]*/gu, (word) => word[0].toUpperCase() + word.slice(1).toLowerCase());
    default:
      return raw;
  }
}

/** Konva.Text's native `textDecoration` accepts a space-separated combination of "underline" and
 *  "line-through" and draws both — no custom overlay needed for either straight or (per-glyph)
 *  curved text. */
function textDecorationFor(obj: DesignObjectRecord): string {
  const parts: string[] = [];
  if (obj.underline) parts.push("underline");
  if (obj.strikethrough) parts.push("line-through");
  return parts.join(" ");
}

/** Shared shadow prop bundle for the "shadow"/"lift"/"glow" effect presets — all three are the
 *  same underlying Konva shadow capability with different default color/blur/offset (set when the
 *  customer picks the preset in the Effects popover); rendering only ever reads the raw fields,
 *  never the preset name, so a customer who nudges the sliders after picking "Lift" isn't fighting
 *  a hardcoded preset. */
function shadowPropsFor(obj: DesignObjectRecord): {
  shadowEnabled: boolean;
  shadowColor?: string;
  shadowOpacity?: number;
  shadowBlur?: number;
  shadowOffsetX?: number;
  shadowOffsetY?: number;
} {
  const active = obj.effectType === "shadow" || obj.effectType === "lift" || obj.effectType === "glow";
  if (!active) return { shadowEnabled: false };
  return {
    shadowEnabled: true,
    shadowColor: obj.shadowColor ?? "#000000",
    shadowOpacity: obj.shadowOpacity ?? 0.5,
    shadowBlur: obj.shadowBlur ?? 6,
    shadowOffsetX: obj.shadowOffsetX ?? 2,
    shadowOffsetY: obj.shadowOffsetY ?? 2,
  };
}

function fillFor(obj: DesignObjectRecord): string {
  if (obj.effectType === "hollow") return "transparent";
  return obj.fill ?? "#171412";
}

function DesignTextNode({
  obj,
  box,
  interactive,
  onSelect,
  onCommit,
  onEditRequest,
  onDragMove,
  onDragEnd,
  nodeRef,
  onClickSwitch,
}: {
  obj: DesignObjectRecord;
  box: { x: number; y: number; width: number; height: number };
  interactive: boolean;
  onSelect: () => void;
  onCommit: (patch: Partial<DesignObjectRecord>) => void;
  onEditRequest: () => void;
  onDragMove: (topLeftX: number, topLeftY: number, width: number, height: number) => { x: number; y: number };
  onDragEnd: () => void;
  nodeRef: (node: Konva.Text | Konva.Group | null) => void;
  onClickSwitch?: () => void;
}) {
  const x = box.x + obj.normalizedX * box.width;
  const y = box.y + obj.normalizedY * box.height;
  const width = obj.normalizedWidth * box.width;
  const height = obj.normalizedHeight * box.height;
  const fontSize = obj.fontSize ?? 28;
  const clickHandler = interactive ? onSelect : onClickSwitch;
  // Font registry upgrade: with 100+ on-demand-loaded fonts, the requested family may still be
  // fetching the first time this object renders — this triggers the load and re-renders once it
  // resolves, so Konva never permanently bakes in geometry measured against a fallback face (both
  // straight Text's native layout AND curved text's own per-glyph measureText below depend on it).
  useFontReady(obj.fontFamily);
  const resolvedFontFamily = normalizeFontFamilyCss(obj.fontFamily);

  const dragHandlers = !interactive
    ? { onClick: clickHandler, onTap: clickHandler }
    : {
        onClick: onSelect,
        onTap: onSelect,
        onDblClick: onEditRequest,
        onDblTap: onEditRequest,
        onDragMove: (e: Konva.KonvaEventObject<DragEvent>) => {
          const node = e.target;
          const snapped = onDragMove(node.x(), node.y(), width, height);
          node.x(snapped.x);
          node.y(snapped.y);
        },
        onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => {
          onDragEnd();
          onCommit({
            normalizedX: (e.target.x() - box.x) / box.width,
            normalizedY: (e.target.y() - box.y) / box.height,
          });
        },
      };

  if (obj.curve) {
    // Curved text: one Text node per glyph, arced — see curvedText.ts. The invisible bounding Rect
    // is what the Transformer actually grabs (Konva can't usefully resize-handle a multi-child
    // Group of independently-rotated glyphs), so the whole composition drags/rotates/resizes as
    // one unit even though it's several Text nodes underneath — Layers still shows a single item
    // (StudioClient never creates separate DesignObjectRecords per glyph). (Not wired into the
    // smart alignment guides — its drag anchor is its visual center rather than a top-left box,
    // and this is a rare enough object type that the added coordinate-conversion isn't worth it
    // here.)
    const glyphs = layoutCurvedText(
      displayTextFor(obj),
      fontSize,
      obj.letterSpacing ?? 0,
      obj.curve,
      resolvedFontFamily,
      obj.bold,
      obj.italic,
    );
    // Real bounding box from the actual laid-out glyphs, not a fixed guess — a tight curve (small
    // |curve|) and an extreme one (±100) have very different vertical sag, and a fixed-height hit
    // rect either wastes empty selectable space or (worse, at high curve) clips off part of the
    // visible arc entirely. Half-glyph-width/height margins account for each glyph's own box
    // around its x/y anchor, not just the anchor point itself.
    const glyphXs = glyphs.map((g) => g.x);
    const glyphYs = glyphs.map((g) => g.y);
    const hMargin = fontSize * 0.65;
    const bboxMinX = glyphs.length ? Math.min(...glyphXs) - hMargin : -width / 2;
    const bboxMaxX = glyphs.length ? Math.max(...glyphXs) + hMargin : width / 2;
    const bboxMinY = glyphs.length ? Math.min(...glyphYs) - fontSize * 1.1 : -fontSize;
    const bboxMaxY = glyphs.length ? Math.max(...glyphYs) + fontSize * 1.3 : fontSize * 1.4;
    return (
      <Group
        ref={nodeRef as unknown as (node: Konva.Group | null) => void}
        x={x + width / 2}
        y={y + fontSize}
        rotation={obj.rotation}
        opacity={obj.opacity}
        draggable={interactive}
        onClick={clickHandler}
        onTap={clickHandler}
        onDragEnd={
          interactive
            ? (e) =>
                onCommit({
                  normalizedX: (e.target.x() - width / 2 - box.x) / box.width,
                  normalizedY: (e.target.y() - fontSize - box.y) / box.height,
                })
            : undefined
        }
        onTransformEnd={
          interactive
            ? (e) => {
                // Corner-handle resize (Section "CURVE + RESIZE"): scales fontSize uniformly, which
                // is what makes the WHOLE composition — arc radius, glyph spacing, everything —
                // re-derive itself as one coherent shape on the next render (layoutCurvedText is a
                // pure function of fontSize), rather than leaving a raw Konva scale transform
                // sitting on the node that re-renders would silently fight or wipe out.
                const node = e.target;
                const scale = (Math.abs(node.scaleX()) + Math.abs(node.scaleY())) / 2;
                node.scaleX(1);
                node.scaleY(1);
                const newFontSize = Math.max(6, Math.round(fontSize * scale));
                onCommit({
                  normalizedX: (node.x() - width / 2 - box.x) / box.width,
                  normalizedY: (node.y() - fontSize - box.y) / box.height,
                  fontSize: newFontSize,
                  rotation: node.rotation(),
                });
              }
            : undefined
        }
      >
        <Rect x={bboxMinX} y={bboxMinY} width={bboxMaxX - bboxMinX} height={bboxMaxY - bboxMinY} fill="transparent" />
        {glyphs.map((g, i) => (
          <KonvaText
            key={i}
            text={g.char}
            x={g.x}
            y={g.y}
            fontSize={fontSize}
            fontFamily={resolvedFontFamily}
            fontStyle={fontStyleFor(obj)}
            textDecoration={textDecorationFor(obj)}
            fill={fillFor(obj)}
            stroke={obj.strokeColor ?? undefined}
            strokeWidth={obj.strokeColor && obj.strokeWidth ? obj.strokeWidth : 0}
            {...shadowPropsFor(obj)}
            rotation={g.rotationDeg}
            offsetX={0}
            listening={false}
          />
        ))}
      </Group>
    );
  }

  const showBackground = obj.effectType === "background";
  const bgPaddingPx = obj.bgPadding ?? 10;

  return (
    <>
      {showBackground && (
        <Rect
          x={x - bgPaddingPx}
          y={y - bgPaddingPx}
          width={width + bgPaddingPx * 2}
          height={height + bgPaddingPx * 2}
          fill={obj.bgColor ?? "#171412"}
          cornerRadius={obj.bgCornerRadius ?? 8}
          rotation={obj.rotation}
          opacity={obj.opacity}
          listening={false}
        />
      )}
      <KonvaText
      ref={nodeRef as unknown as (node: Konva.Text | null) => void}
      text={displayTextFor(obj)}
      x={x}
      y={y}
      width={width}
      align={obj.align ?? "left"}
      letterSpacing={obj.letterSpacing ?? 0}
      lineHeight={obj.lineHeight ?? 1.15}
      fontSize={fontSize}
      fontFamily={resolvedFontFamily}
      fontStyle={fontStyleFor(obj)}
      textDecoration={textDecorationFor(obj)}
      fill={fillFor(obj)}
      stroke={obj.strokeColor ?? undefined}
      strokeWidth={obj.strokeColor && obj.strokeWidth ? obj.strokeWidth : 0}
      {...shadowPropsFor(obj)}
      rotation={obj.rotation}
      opacity={obj.opacity}
      draggable={interactive}
      {...dragHandlers}
      onTransformEnd={
        interactive
          ? (e) => {
              const node = e.target;
              const scaleX = node.scaleX();
              node.scaleX(1);
              node.scaleY(1);
              // Same floor as the curved-text branch above (and TextToolbar's own 6-500 range) --
              // without it, a corner-drag toward zero produced a near-zero/negative fontSize with
              // no way to select or resize the text back on canvas.
              const newFontSize = Math.max(6, Math.min(500, Math.round(fontSize * scaleX)));
              onCommit({
                normalizedX: (node.x() - box.x) / box.width,
                normalizedY: (node.y() - box.y) / box.height,
                normalizedWidth: Math.max(0.01, (node.width() * scaleX) / box.width),
                fontSize: newFontSize,
                rotation: node.rotation(),
              });
            }
          : undefined
      }
      />
    </>
  );
}

// Original Maple line art (0-100 viewBox) for the three shapes with no clean Konva primitive —
// everything else below maps onto a native Konva component (Rect/Circle/Ellipse/RegularPolygon/
// Star/Arrow), per the brief's "do not depend on external libraries for basic shapes." Heart
// reuses the exact path already hand-drawn for the Heart graphic in assetProviders.ts (same mark,
// now also available as a native fill/stroke/resizable shape rather than only a fixed asset).
const SHAPE_PATHS: Record<string, string> = {
  heart: "M50 88 C10 62 6 34 26 20 C38 12 48 20 50 30 C52 20 62 12 74 20 C94 34 90 62 50 88 Z",
  banner: "M2 30 H98 L88 50 L98 70 H2 L12 50 Z",
  "speech-bubble": "M18 10 H82 Q90 10 90 18 V65 Q90 73 82 73 H40 L25 92 L30 73 H18 Q10 73 10 65 V18 Q10 10 18 10 Z",
};
const SHAPE_PATH_VIEWBOX = 100;

function ShapeNode({
  obj,
  box,
  interactive,
  onSelect,
  onCommit,
  onDragMove,
  onDragEnd,
  nodeRef,
  onClickSwitch,
}: {
  obj: DesignObjectRecord;
  box: { x: number; y: number; width: number; height: number };
  interactive: boolean;
  onSelect: () => void;
  onCommit: (patch: Partial<DesignObjectRecord>) => void;
  onDragMove: (topLeftX: number, topLeftY: number, width: number, height: number) => { x: number; y: number };
  onDragEnd: () => void;
  nodeRef: (node: Konva.Shape | Konva.Group | null) => void;
  onClickSwitch?: () => void;
}) {
  const x = box.x + obj.normalizedX * box.width;
  const y = box.y + obj.normalizedY * box.height;
  const width = obj.normalizedWidth * box.width;
  const height = obj.normalizedHeight * box.height;
  const clickHandler = interactive ? onSelect : onClickSwitch;
  const kind = obj.shapeKind ?? "rectangle";
  const centerAnchored = kind === "circle" || kind === "ellipse" || kind === "triangle" || kind === "polygon" || kind === "star" || kind === "diamond";

  const shared = {
    rotation: obj.rotation,
    opacity: obj.opacity,
    fill: obj.fill ?? "#D41414",
    stroke: obj.strokeColor ?? undefined,
    strokeWidth: obj.strokeWidth ?? 0,
    draggable: interactive,
    onClick: clickHandler,
    onTap: clickHandler,
  };

  // Center-anchored shapes (Circle/Ellipse/RegularPolygon/Star): the node's own x/y IS its
  // center, so drag/transform math converts to/from the top-left convention every other object
  // type (and the smart-guide snapper) uses — this is the same conversion Circle already used
  // before the other center-anchored kinds existed here, just generalized.
  const centerHandlers = centerAnchored
    ? {
        onDragMove: interactive
          ? (e: Konva.KonvaEventObject<DragEvent>) => {
              const node = e.target;
              const snapped = onDragMove(node.x() - width / 2, node.y() - height / 2, width, height);
              node.x(snapped.x + width / 2);
              node.y(snapped.y + height / 2);
            }
          : undefined,
        onDragEnd: interactive
          ? (e: Konva.KonvaEventObject<DragEvent>) => {
              onDragEnd();
              onCommit({
                normalizedX: (e.target.x() - width / 2 - box.x) / box.width,
                normalizedY: (e.target.y() - height / 2 - box.y) / box.height,
              });
            }
          : undefined,
        onTransformEnd: interactive
          ? (e: Konva.KonvaEventObject<Event>) => {
              const node = e.target;
              const scaleX = node.scaleX();
              const scaleY = node.scaleY();
              node.scaleX(1);
              node.scaleY(1);
              const newWidth = width * scaleX;
              const newHeight = height * scaleY;
              onCommit({
                normalizedX: (node.x() - newWidth / 2 - box.x) / box.width,
                normalizedY: (node.y() - newHeight / 2 - box.y) / box.height,
                normalizedWidth: newWidth / box.width,
                normalizedHeight: newHeight / box.height,
                rotation: node.rotation(),
              });
            }
          : undefined,
      }
    : {
        onDragMove: interactive
          ? (e: Konva.KonvaEventObject<DragEvent>) => {
              const node = e.target;
              const snapped = onDragMove(node.x(), node.y(), width, height);
              node.x(snapped.x);
              node.y(snapped.y);
            }
          : undefined,
        onDragEnd: interactive
          ? (e: Konva.KonvaEventObject<DragEvent>) => {
              onDragEnd();
              onCommit({
                normalizedX: (e.target.x() - box.x) / box.width,
                normalizedY: (e.target.y() - box.y) / box.height,
              });
            }
          : undefined,
        onTransformEnd: interactive
          ? (e: Konva.KonvaEventObject<Event>) => {
              const node = e.target;
              const scaleX = node.scaleX();
              const scaleY = node.scaleY();
              node.scaleX(1);
              node.scaleY(1);
              const newWidth = width * scaleX;
              const newHeight = height * scaleY;
              onCommit({
                normalizedX: (node.x() - box.x) / box.width,
                normalizedY: (node.y() - box.y) / box.height,
                normalizedWidth: newWidth / box.width,
                normalizedHeight: newHeight / box.height,
                rotation: node.rotation(),
              });
            }
          : undefined,
      };

  if (kind === "circle") {
    return (
      <Circle
        ref={nodeRef as unknown as (node: Konva.Circle | null) => void}
        x={x + width / 2}
        y={y + height / 2}
        radius={Math.min(width, height) / 2}
        {...shared}
        {...centerHandlers}
      />
    );
  }
  if (kind === "ellipse") {
    return (
      <Ellipse
        ref={nodeRef as unknown as (node: Konva.Ellipse | null) => void}
        x={x + width / 2}
        y={y + height / 2}
        radiusX={width / 2}
        radiusY={height / 2}
        {...shared}
        {...centerHandlers}
      />
    );
  }
  if (kind === "triangle" || kind === "polygon" || kind === "diamond") {
    // Konva draws a RegularPolygon with its first vertex at the top (12 o'clock) for any side
    // count — sides:4 already reads as a diamond/rhombus with no extra rotation offset needed.
    const sides = kind === "triangle" ? 3 : kind === "diamond" ? 4 : 6;
    return (
      <RegularPolygon
        ref={nodeRef as unknown as (node: Konva.RegularPolygon | null) => void}
        x={x + width / 2}
        y={y + height / 2}
        sides={sides}
        radius={Math.min(width, height) / 2}
        {...shared}
        {...centerHandlers}
      />
    );
  }
  if (kind === "star") {
    const radius = Math.min(width, height) / 2;
    return (
      <Star
        ref={nodeRef as unknown as (node: Konva.Star | null) => void}
        x={x + width / 2}
        y={y + height / 2}
        numPoints={5}
        innerRadius={radius * 0.5}
        outerRadius={radius}
        {...shared}
        {...centerHandlers}
      />
    );
  }
  if (kind === "line" || kind === "arrow") {
    const LineOrArrow = kind === "arrow" ? Arrow : Line;
    // Neither fully top-left nor fully center anchored: x is the left edge, y is vertically
    // centered (points run horizontally from the node's own origin) — its own dedicated
    // conversion, distinct from both centerHandlers branches above.
    return (
      <LineOrArrow
        ref={nodeRef as unknown as (node: Konva.Line | Konva.Arrow | null) => void}
        x={x}
        y={y + height / 2}
        points={[0, 0, width, 0]}
        lineCap="round"
        pointerLength={kind === "arrow" ? Math.max(8, height * 4) : undefined}
        pointerWidth={kind === "arrow" ? Math.max(8, height * 4) : undefined}
        {...shared}
        fill={kind === "arrow" ? (obj.fill ?? "#171412") : undefined}
        stroke={obj.fill ?? "#171412"}
        strokeWidth={Math.max(2, obj.strokeWidth ?? 4)}
        onDragMove={
          interactive
            ? (e) => {
                const node = e.target;
                const snapped = onDragMove(node.x(), node.y() - height / 2, width, height);
                node.x(snapped.x);
                node.y(snapped.y + height / 2);
              }
            : undefined
        }
        onDragEnd={
          interactive
            ? (e) => {
                onDragEnd();
                onCommit({
                  normalizedX: (e.target.x() - box.x) / box.width,
                  normalizedY: (e.target.y() - height / 2 - box.y) / box.height,
                });
              }
            : undefined
        }
        onTransformEnd={
          interactive
            ? (e) => {
                const node = e.target;
                const scaleX = node.scaleX();
                const scaleY = node.scaleY();
                node.scaleX(1);
                node.scaleY(1);
                const newWidth = width * scaleX;
                const newHeight = height * scaleY;
                onCommit({
                  normalizedX: (node.x() - box.x) / box.width,
                  normalizedY: (node.y() - newHeight / 2 - box.y) / box.height,
                  normalizedWidth: newWidth / box.width,
                  normalizedHeight: newHeight / box.height,
                  rotation: node.rotation(),
                });
              }
            : undefined
        }
      />
    );
  }
  if (kind === "speech-bubble" || kind === "banner" || kind === "heart") {
    return (
      <Path
        ref={nodeRef as unknown as (node: Konva.Path | null) => void}
        x={x}
        y={y}
        data={SHAPE_PATHS[kind]}
        scaleX={width / SHAPE_PATH_VIEWBOX}
        scaleY={height / SHAPE_PATH_VIEWBOX}
        {...shared}
        onDragMove={
          interactive
            ? (e) => {
                const node = e.target;
                const snapped = onDragMove(node.x(), node.y(), width, height);
                node.x(snapped.x);
                node.y(snapped.y);
              }
            : undefined
        }
        onDragEnd={
          interactive
            ? (e) => {
                onDragEnd();
                onCommit({
                  normalizedX: (e.target.x() - box.x) / box.width,
                  normalizedY: (e.target.y() - box.y) / box.height,
                });
              }
            : undefined
        }
        onTransformEnd={
          interactive
            ? (e) => {
                const node = e.target;
                // Path has no native width/height to reset — its scaleX/scaleY already directly
                // encode "how big" (see the render props above), so the post-drag scale IS the
                // new size fraction of the fixed 0-100 path box; nothing needs resetting to 1.
                const newWidth = node.scaleX() * SHAPE_PATH_VIEWBOX;
                const newHeight = node.scaleY() * SHAPE_PATH_VIEWBOX;
                onCommit({
                  normalizedX: (node.x() - box.x) / box.width,
                  normalizedY: (node.y() - box.y) / box.height,
                  normalizedWidth: newWidth / box.width,
                  normalizedHeight: newHeight / box.height,
                  rotation: node.rotation(),
                });
              }
            : undefined
        }
      />
    );
  }
  // "rectangle" / "rounded-rectangle" default
  return (
    <Rect
      ref={nodeRef as unknown as (node: Konva.Rect | null) => void}
      x={x}
      y={y}
      width={width}
      height={height}
      cornerRadius={kind === "rounded-rectangle" ? Math.min(width, height) * 0.22 : 4}
      {...shared}
      {...centerHandlers}
    />
  );
}

/** The inline text-edit textarea — a real HTML element positioned on top of the (responsively
 *  scaled, possibly rotated) canvas, not a Konva node. Its own component so the textarea ref is
 *  declared, assigned and read in one clearly-scoped place (React's ref-usage lint rule flags ref
 *  reads that appear far from where the ref is declared much more readily when they're buried
 *  inside a large parent's render body). */
function EditingTextOverlay({
  editingObj,
  box,
  groupCenterX,
  groupCenterY,
  rotationDeg,
  scale,
  onEditCommit,
}: {
  editingObj: DesignObjectRecord;
  box: { width: number; height: number };
  groupCenterX: number;
  groupCenterY: number;
  rotationDeg: number;
  scale: number;
  onEditCommit: (id: string, content: string) => void;
}) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    // Select the placeholder text once mounted, so typing immediately replaces it instead of
    // inserting mid-string — matters most right after addText() seeds "Your text".
    textareaRef.current?.select();
  }, []);

  const topLeft = localPointToStage(editingObj.normalizedX * box.width, editingObj.normalizedY * box.height, {
    centerX: groupCenterX,
    centerY: groupCenterY,
    width: box.width,
    height: box.height,
    rotationDeg,
  });

  function commit() {
    onEditCommit(editingObj.id, textareaRef.current?.value ?? "");
  }

  return (
    <div
      className="absolute z-10 rounded-lg border-2 border-crimson bg-white/95 p-1 shadow-lg"
      style={{
        left: topLeft.x * scale,
        top: topLeft.y * scale,
        width: Math.max(120, editingObj.normalizedWidth * box.width * scale),
        transform: rotationDeg ? `rotate(${rotationDeg}deg)` : undefined,
        transformOrigin: "top left",
      }}
    >
      <textarea
        key={editingObj.id}
        ref={textareaRef}
        autoFocus
        defaultValue={editingObj.content ?? ""}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            commit();
          }
          if (e.key === "Escape") onEditCommit(editingObj.id, editingObj.content ?? "");
        }}
        rows={2}
        className="w-full resize-none border-none bg-transparent text-sm text-ink-900 outline-none"
        style={{ fontFamily: editingObj.fontFamily ?? undefined, fontSize: (editingObj.fontSize ?? 16) * scale }}
        aria-label="Edit text"
      />
    </div>
  );
}

function normalizeDeg(deg: number): number {
  return Math.round(((deg % 360) + 540) % 360 - 180);
}

function boxFor(location: DesignSideType, override?: { widthIn: number; heightIn: number }) {
  const geometry = override ? bannerPlacementGeometry(override.widthIn, override.heightIn) : PLACEMENT_GEOMETRY[location];
  return {
    box: { x: 0, y: 0, width: geometry.widthFrac * NATURAL_WIDTH, height: geometry.heightFrac * NATURAL_HEIGHT },
    groupCenterX: (geometry.xFrac + geometry.widthFrac / 2) * NATURAL_WIDTH,
    groupCenterY: (geometry.yFrac + geometry.heightFrac / 2) * NATURAL_HEIGHT,
    rotationDeg: geometry.rotationDeg,
  };
}

/** Safe-area/bleed guide inset, in the same local box-pixel coordinates as `boxFor`'s box. Round
 *  4B Phase 4/5: PRINT_AREAS.safeMarginIn has existed since the print-area model was built but was
 *  never actually drawn anywhere (confirmed by direct code search) -- a real, disclosed gap. This
 *  converts the real safeMarginIn (inches) into a pixel inset using the SAME widthIn/heightIn the
 *  box's own pixel size was computed from (the real per-order override for a variable-size
 *  location like canvas-face, or the fixed PRINT_AREAS entry otherwise), so the guide always
 *  matches the box it's drawn inside, never a mismatched placeholder ratio. Returns null when the
 *  inset would consume the whole box (a pathological tiny print area), rather than draw a
 *  nonsensical inverted/negative rectangle. */
function safeMarginInsetFor(
  location: DesignSideType,
  box: { width: number; height: number },
  override?: { widthIn: number; heightIn: number },
) {
  const areaIn = override ?? PRINT_AREAS[location];
  const { safeMarginIn } = PRINT_AREAS[location];
  if (safeMarginIn <= 0 || areaIn.widthIn <= 0 || areaIn.heightIn <= 0) return null;
  const insetX = (safeMarginIn / areaIn.widthIn) * box.width;
  const insetY = (safeMarginIn / areaIn.heightIn) * box.height;
  const width = box.width - insetX * 2;
  const height = box.height - insetY * 2;
  if (width <= 0 || height <= 0) return null;
  return { x: insetX, y: insetY, width, height };
}

export function CanvasStage({
  layers,
  mockupUrl,
  onMockupStatusChange,
  selectedId,
  onSelect,
  onCommitObject,
  editingTextId,
  onEditRequest,
  onEditCommit,
  onSwitchLocation,
  readOnly = false,
  placementPreview = false,
  studioMode,
  zoom = 1,
  onZoomChange,
  onCancelDragCommit,
  fitMode = "contain",
}: {
  /** Every location visible in this canvas right now — see CanvasLayerSpec. Exactly one should be
   *  `active` in an editable canvas; pass a single-entry array with `active: false` for a plain
   *  read-only single-location view (ReviewPanel's per-location cell, a schematic view, etc). */
  layers: CanvasLayerSpec[];
  mockupUrl: string | null;
  /** Reports the garment photo's own load status -- "idle" when there's genuinely no photo URL
   *  for this location (never blocks anything, see MockupImageLayer), "failed" only on a real
   *  load failure. ReviewPanel uses this to refuse approval while any visible mockup has actually
   *  failed to load, instead of only checking whether a URL exists at all. Optional -- the live
   *  editor (StudioClient) doesn't need this, since nothing there is being "approved." */
  onMockupStatusChange?: (status: "idle" | "loading" | "loaded" | "failed") => void;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onCommitObject: (id: string, patch: Partial<DesignObjectRecord>) => void;
  editingTextId: string | null;
  onEditRequest: (id: string) => void;
  onEditCommit: (id: string, content: string) => void;
  /** Clicking artwork that belongs to a non-active layer switches editing to that layer's location
   *  — optional; omit to leave other layers' artwork visible but inert (still satisfies "artwork
   *  must remain visible" on its own). */
  onSwitchLocation?: (location: DesignSideType) => void;
  readOnly?: boolean;
  /** True when this location has no real per-location product photo and is rendering the generic
   *  garment silhouette instead — see productDecorationProfile.ts. Swaps the "Print area" badge
   *  for an explicit "Placement Preview" one so a customer never mistakes it for exact photography. */
  placementPreview?: boolean;
  /** Round 4B Phase 5 — the restored Mode A/B/C classification (studioModes.ts) for whichever
   *  location this canvas is showing. Optional and purely additive: omitting it keeps the original
   *  two-state "Print area"/"Placement Preview" badge (every read-only caller that hasn't been
   *  threaded through yet, e.g. a fixed single-location schematic view). Passing it swaps in the
   *  three distinct, owner-worded badges/labels instead of collapsing Mode B and Mode C together. */
  studioMode?: StudioMode;
  zoom?: number;
  /** Lets a two-finger pinch gesture drive the same zoom value the +/- buttons control — omit for
   *  a canvas whose zoom is fixed by its caller (ReviewPanel's read-only cells etc.); pinch then
   *  simply has no effect on scale, but panning still works. */
  onZoomChange?: (zoom: number) => void;
  /** Called right after a two-finger pinch force-cancels a Konva drag that was already in
   *  progress on a design object -- see the comment at this function's one call site
   *  (handleStageTouchStart) for why that cancellation itself needs undoing. Omit for a read-only
   *  canvas, where nothing is ever draggable in the first place. */
  onCancelDragCommit?: () => void;
  fitMode?: "contain" | "width";
}) {
  const { containerRef, scale: fitScale, containerSize } = useResponsiveScale(fitMode === "contain");
  const scale = fitScale * zoom;
  const stageRef = useRef<Konva.Stage | null>(null);
  // Touch-only viewport offset -- never written by mouse/trackpad input, so desktop's existing
  // overflow-auto scrollbar panning (the only pan affordance that existed before this) is
  // completely untouched; see the gesture handlers and touchAction below.
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const touchGestureRef = useRef<TouchGesture | null>(null);
  // Separate from touchGestureRef (which tracks pan/pinch mode) because it must survive a
  // mid-gesture pinch<->pan handoff (lifting to one finger, or a second finger joining a pan) --
  // whichever node this holds stays non-draggable for the WHOLE multi-touch sequence, not just the
  // instant two fingers first touched down, and is only restored once every finger has lifted.
  const suspendedDragNodeRef = useRef<Konva.Node | null>(null);
  const activeLocationForPan = layers.find((l) => l.active)?.location ?? null;

  const contentWidth = NATURAL_WIDTH * scale;
  const contentHeight = NATURAL_HEIGHT * scale;
  const maxPanX = Math.max(0, (contentWidth - containerSize.width) / 2);
  const maxPanY = Math.max(0, (contentHeight - containerSize.height) / 2);
  const clampPan = useCallback(
    (p: { x: number; y: number }) => ({ x: clamp(p.x, -maxPanX, maxPanX), y: clamp(p.y, -maxPanY, maxPanY) }),
    [maxPanX, maxPanY],
  );

  // Both adjusted during render rather than in an effect -- the same "derived state from a
  // changed value" pattern StudioClient already uses for lastSelectedId/mobileInspectorOpen --
  // since these just synchronize `pan` to a value React already knows this render, not to
  // anything external.
  //
  // Re-clamp whenever the available room changes (container resize, zoom via the +/- buttons):
  // without this, zooming back out after a touch-pan leaves the view stuck off-center since
  // maxPanX/Y shrinks but the stale pan value doesn't.
  const [lastPanBounds, setLastPanBounds] = useState({ maxPanX, maxPanY });
  if (lastPanBounds.maxPanX !== maxPanX || lastPanBounds.maxPanY !== maxPanY) {
    setLastPanBounds({ maxPanX, maxPanY });
    setPan((p) => clampPan(p));
  }
  // Switching print locations (Front -> Back, etc.) starts that location's view centered, same as
  // its own independent zoom level already does via zoomByLocation in StudioClient.
  const [lastActiveLocationForPan, setLastActiveLocationForPan] = useState(activeLocationForPan);
  if (activeLocationForPan !== lastActiveLocationForPan) {
    setLastActiveLocationForPan(activeLocationForPan);
    setPan({ x: 0, y: 0 });
  }

  /** Two fingers always means "move the viewport," never "move this object," for as long as any
   *  of them stay down -- even though only the FIRST finger's touchstart can land on a draggable
   *  node at all (a second finger joining mid-gesture doesn't retarget Konva's drag binding).
   *  Konva's own drag system binds to a node at its OWN touchstart and, left alone, would start
   *  (or continue) dragging it purely from that one finger's movement, regardless of what the
   *  other finger is doing -- disabling draggable for the gesture's duration is what actually
   *  prevents that, not just reacting after the fact: stopDrag() only cancels a drag already in
   *  progress, but Konva waits for a move past its own threshold before setting isDragging(), so
   *  calling it once at touchstart is too early to catch a drag that starts on the very next
   *  touchmove. isDragging()+stopDrag()+onCancelDragCommit handles the rarer case where touch one
   *  had already been dragging (e.g. briefly, before touch two landed) when this fires. */
  function suspendNodeDrag(target: Konva.Node, stage: Konva.Stage | null) {
    if (!target || target === stage || typeof target.draggable !== "function") return;
    if (target.isDragging?.()) {
      target.stopDrag();
      onCancelDragCommit?.();
    }
    target.draggable(false);
    suspendedDragNodeRef.current = target;
  }

  function restoreSuspendedDrag() {
    suspendedDragNodeRef.current?.draggable(true);
    suspendedDragNodeRef.current = null;
  }

  function handleStageTouchStart(e: Konva.KonvaEventObject<TouchEvent>) {
    const touches = e.evt.touches;
    const stage = e.target.getStage();
    if (touches.length === 2) {
      suspendNodeDrag(e.target, stage);
      touchGestureRef.current = {
        mode: "pinch",
        startDist: touchDistance(touches[0], touches[1]),
        startZoom: zoom,
        startMid: touchMidpoint(touches[0], touches[1]),
        startPan: pan,
      };
    } else if (touches.length === 1 && stage && e.target === stage) {
      // One finger on empty canvas background (never on an object -- Konva's own hit test via
      // e.target already distinguishes that) pans the viewport instead of doing nothing, which is
      // what happened before this.
      touchGestureRef.current = {
        mode: "pan",
        startClientX: touches[0].clientX,
        startClientY: touches[0].clientY,
        startPan: pan,
      };
    } else {
      // Single finger on a design object: leave Konva's existing node-drag entirely alone.
      touchGestureRef.current = null;
    }
  }

  function handleStageTouchMove(e: Konva.KonvaEventObject<TouchEvent>) {
    const gesture = touchGestureRef.current;
    if (!gesture) return;
    const touches = e.evt.touches;
    if (gesture.mode === "pinch" && touches.length >= 2) {
      e.evt.preventDefault();
      const dist = touchDistance(touches[0], touches[1]);
      const mid = touchMidpoint(touches[0], touches[1]);
      const newZoom = clamp(gesture.startZoom * (dist / gesture.startDist), MIN_ZOOM, MAX_ZOOM);
      onZoomChange?.(newZoom);
      setPan(
        clampPan({
          x: gesture.startPan.x + (mid.x - gesture.startMid.x),
          y: gesture.startPan.y + (mid.y - gesture.startMid.y),
        }),
      );
    } else if (gesture.mode === "pan" && touches.length === 1) {
      e.evt.preventDefault();
      setPan(
        clampPan({
          x: gesture.startPan.x + (touches[0].clientX - gesture.startClientX),
          y: gesture.startPan.y + (touches[0].clientY - gesture.startClientY),
        }),
      );
    } else if (gesture.mode === "pan" && touches.length === 2) {
      // A second finger landed mid-pan -- hand off to pinch from here rather than ignoring it,
      // matching how a real two-finger gesture is expected to behave.
      suspendNodeDrag(e.target, e.target.getStage());
      touchGestureRef.current = {
        mode: "pinch",
        startDist: touchDistance(touches[0], touches[1]),
        startZoom: zoom,
        startMid: touchMidpoint(touches[0], touches[1]),
        startPan: pan,
      };
    }
  }

  /** Round 5B Section 04-A: dedicated mouse-wheel zoom, confirmed genuinely missing (no "wheel"
   *  handler existed anywhere in the Studio tree before this). Scoped to Ctrl/Cmd+wheel only --
   *  that's the same signal a trackpad pinch sends through the browser's wheel event (ctrlKey is
   *  set automatically, not literally "Ctrl held"), and browsers already intercept it to zoom the
   *  whole page, so capturing it here to zoom the canvas instead is additive, not a behavior
   *  change. A plain wheel (no ctrlKey) is deliberately left alone: the container above already
   *  goes `overflow-auto` once zoom > 1, and native wheel-scroll is how desktop users pan a
   *  zoomed-in canvas today -- stealing plain wheel for zoom would silently remove that. */
  function handleStageWheel(e: Konva.KonvaEventObject<WheelEvent>) {
    if (!e.evt.ctrlKey || !onZoomChange) return;
    e.evt.preventDefault();
    const newZoom = clamp(zoom - e.evt.deltaY * 0.001, MIN_ZOOM, MAX_ZOOM);
    onZoomChange(newZoom);
  }

  function handleStageTouchEnd(e: Konva.KonvaEventObject<TouchEvent>) {
    const touches = e.evt.touches;
    const gesture = touchGestureRef.current;
    if (gesture?.mode === "pinch" && touches.length === 1) {
      // Lifted one finger during a pinch -- keep going as a one-finger pan with the remaining
      // finger rather than dropping the gesture entirely. The suspended node (if any) stays
      // non-draggable until this finger lifts too, not just back down to one.
      touchGestureRef.current = { mode: "pan", startClientX: touches[0].clientX, startClientY: touches[0].clientY, startPan: pan };
    } else if (touches.length === 0) {
      touchGestureRef.current = null;
      restoreSuspendedDrag();
    }
  }

  const transformerRef = useRef<Konva.Transformer | null>(null);
  const nodeRefs = useRef<Map<string, Konva.Node>>(new Map());
  // Bumped once an image object's Konva node actually mounts — see DesignImageNode's own effect
  // and the comment there. The Transformer-attach effect below depends on this in addition to
  // selectedId, which is what fixes the "uploaded image isn't selectable until you move it" bug:
  // an image's Konva node doesn't exist until its (async) <img> has loaded, so the very first
  // render right after upload has no node in nodeRefs yet — without this, the attach effect runs
  // once, finds nothing, and never runs again once the image finishes loading and registers its
  // ref. useCallback (stable, empty deps — setState setters are always stable) rather than a
  // fresh closure every render: DesignImageNode's effect depends on this function's identity, and
  // a fresh one each render would re-fire that effect every render forever.
  const [nodeVersion, setNodeVersion] = useState(0);
  const bumpNodeVersion = useCallback(() => setNodeVersion((v) => v + 1), []);
  const [guides, setGuides] = useState<{ v: number | null; h: number | null }>({ v: null, h: null });
  const [rotateReadout, setRotateReadout] = useState<{ x: number; y: number; deg: number } | null>(null);

  const activeLayer = layers.find((l) => l.active) ?? null;
  const activeGeometry = activeLayer ? boxFor(activeLayer.location, activeLayer.printAreaOverrideIn) : null;

  useEffect(() => {
    const transformer = transformerRef.current;
    if (!transformer) return;
    const node = selectedId ? nodeRefs.current.get(selectedId) : null;
    transformer.nodes(node ? [node] : []);
    transformer.getLayer()?.batchDraw();
  }, [selectedId, layers, nodeVersion]);

  const editingObj = editingTextId ? layers.flatMap((l) => l.objects).find((o) => o.id === editingTextId) : null;

  /** Smart alignment guides (STUDIO V3 brief, Section 3): snaps a dragged object's TOP-LEFT corner
   *  against the active print area's own center/edges and every other visible object's edges/center
   *  on that SAME print area — never against a different location's artwork, even when it's visible
   *  in the same composite view (the brief is explicit: "do not snap to objects belonging to
   *  unrelated garment surfaces"). Returns the (possibly adjusted) top-left position; callers pass
   *  their own node's current position/size and apply the result straight back onto the Konva node. */
  function snapDrag(objId: string, x: number, y: number, width: number, height: number): { x: number; y: number } {
    if (!activeLayer || !activeGeometry) return { x, y };
    const threshold = SNAP_CATCH_PX / (scale || 1);
    const box = activeGeometry.box;
    const vTargets = [0, box.width / 2, box.width];
    const hTargets = [0, box.height / 2, box.height];
    for (const o of activeLayer.objects) {
      if (o.id === objId || o.hidden) continue;
      const ow = o.normalizedWidth * box.width;
      const oh = o.normalizedHeight * box.height;
      const ox = o.normalizedX * box.width;
      const oy = o.normalizedY * box.height;
      vTargets.push(ox, ox + ow / 2, ox + ow);
      hTargets.push(oy, oy + oh / 2, oy + oh);
    }
    let snapX = x;
    let vGuide: number | null = null;
    for (const cx of [x, x + width / 2, x + width]) {
      for (const t of vTargets) {
        if (Math.abs(cx - t) < threshold) {
          snapX = x + (t - cx);
          vGuide = t;
        }
      }
    }
    let snapY = y;
    let hGuide: number | null = null;
    for (const cy of [y, y + height / 2, y + height]) {
      for (const t of hTargets) {
        if (Math.abs(cy - t) < threshold) {
          snapY = y + (t - cy);
          hGuide = t;
        }
      }
    }
    setGuides({ v: vGuide, h: hGuide });
    return { x: snapX, y: snapY };
  }

  function clearGuides() {
    setGuides({ v: null, h: null });
  }

  // QR codes must resize as squares (Section "QR ASPECT RATIO": "Do not allow free distortion") —
  // Konva's Transformer takes keepRatio/enabledAnchors as stage-level props, not per-node, so this
  // looks up whichever object is currently selected (across every layer, active or not) to decide.
  const selectedObj = selectedId ? layers.flatMap((l) => l.objects).find((o) => o.id === selectedId) : null;
  const selectedIsQr = selectedObj?.type === "qr";

  const preparedLayers = layers.map((layer) => {
    const { box, groupCenterX, groupCenterY, rotationDeg } = boxFor(layer.location, layer.printAreaOverrideIn);
    const interactive = !readOnly && layer.active;
    const renderObjects = layer.objects
      .filter((o) => !o.hidden)
      .map((obj) => ({
        obj,
        onClickSwitch: !interactive && !readOnly && onSwitchLocation ? () => onSwitchLocation(layer.location) : undefined,
      }));
    const safeMarginInset = safeMarginInsetFor(layer.location, box, layer.printAreaOverrideIn);
    return { layer, box, groupCenterX, groupCenterY, rotationDeg, shouldClip: rotationDeg !== 0, interactive, renderObjects, safeMarginInset };
  });

  return (
    <div
      ref={containerRef}
      className={cn(
        "relative",
        fitMode === "contain" ? "flex h-full w-full items-center justify-center" : "mx-auto flex w-full items-center justify-center",
        zoom > 1 && "overflow-auto",
      )}
      // touch-action only governs touch-driven gestures (pinch/pan), never mouse/trackpad -- the
      // overflow-auto scrollbar panning above stays exactly as it worked before this for desktop;
      // this just stops the browser's own native touch-pan/pinch-zoom from fighting the gesture
      // handlers on the Stage below, which now do that job deliberately.
      style={{ ...(fitMode === "width" ? { maxWidth: NATURAL_WIDTH } : {}), touchAction: "none" }}
    >
      <div
        className="relative"
        style={{
          width: NATURAL_WIDTH * scale,
          height: NATURAL_HEIGHT * scale,
          transform: pan.x || pan.y ? `translate(${pan.x}px, ${pan.y}px)` : undefined,
        }}
      >
        <MockupImageLayer url={mockupUrl} onStatusChange={onMockupStatusChange} />
        <Stage
          ref={stageRef}
          width={NATURAL_WIDTH * scale}
          height={NATURAL_HEIGHT * scale}
          scaleX={scale}
          scaleY={scale}
          onMouseDown={(e) => {
            if (!readOnly && e.target === e.target.getStage()) onSelect(null);
          }}
          onTouchStart={handleStageTouchStart}
          onTouchMove={handleStageTouchMove}
          onTouchEnd={handleStageTouchEnd}
          onTouchCancel={handleStageTouchEnd}
          onWheel={handleStageWheel}
          // z-0: an explicit baseline so MockupImageLayer's conditional z-10 (shown only once its
          // photo fails, to make its Retry button actually clickable -- see that component's own
          // comment) reliably wins the stacking comparison, rather than relying on implicit
          // DOM-order stacking that happened to put this canvas on top.
          className="absolute inset-0 z-0 overflow-hidden rounded-3xl"
        >
          <Layer>
            {preparedLayers.map(({ layer, box, groupCenterX, groupCenterY, rotationDeg, shouldClip, interactive, renderObjects, safeMarginInset }) => {
              return (
                // This Group IS the print area's local coordinate space (Section 8/9 of the earlier
                // brief) — positioned at the mockup location's center and rotated by rotationDeg,
                // with offsetX/Y set to its own half-size so rotation pivots around its center.
                // Every child below is drawn in LOCAL, unrotated coordinates; Konva's own transform
                // is what makes them appear correctly on the mockup. One Group per open location
                // sharing this view (STUDIO V3): only the active one gets the dashed boundary and
                // Transformer/drag/select — the rest render their real artwork at full opacity so
                // the composite reads as "what the finished garment actually looks like."
                <Group
                  key={layer.location}
                  x={groupCenterX}
                  y={groupCenterY}
                  offsetX={box.width / 2}
                  offsetY={box.height / 2}
                  rotation={rotationDeg}
                  clipX={shouldClip ? 0 : undefined}
                  clipY={shouldClip ? 0 : undefined}
                  clipWidth={shouldClip ? box.width : undefined}
                  clipHeight={shouldClip ? box.height : undefined}
                >
                  {interactive && !readOnly && (
                    <Rect
                      x={box.x}
                      y={box.y}
                      width={box.width}
                      height={box.height}
                      stroke="#D41414"
                      strokeWidth={1}
                      dash={[6, 6]}
                      listening={false}
                      opacity={0.55}
                    />
                  )}
                  {/* Round 4B Phase 4/5: the real safe-area/bleed guide PRINT_AREAS.safeMarginIn
                      always carried but never drew -- a thinner, differently-dashed inner
                      boundary so it reads as "keep clear of this" without being confused for the
                      outer print-area edge above. */}
                  {interactive && !readOnly && safeMarginInset && (
                    <Rect
                      x={safeMarginInset.x}
                      y={safeMarginInset.y}
                      width={safeMarginInset.width}
                      height={safeMarginInset.height}
                      stroke="#2563EB"
                      strokeWidth={1}
                      dash={[2, 4]}
                      listening={false}
                      opacity={0.45}
                    />
                  )}
                  {interactive && guides.v !== null && (
                    <Line points={[guides.v, -40, guides.v, box.height + 40]} stroke={GUIDE_COLOR} strokeWidth={1} listening={false} />
                  )}
                  {interactive && guides.h !== null && (
                    <Line points={[-40, guides.h, box.width + 40, guides.h]} stroke={GUIDE_COLOR} strokeWidth={1} listening={false} />
                  )}
                  {renderObjects.map(({ obj, onClickSwitch }) => {
                    // Plain per-render closures, assigned directly to the `ref` prop each node
                    // type forwards onto its Konva node — this is the sanctioned place refs get
                    // written (React calls it during commit, never during render itself), so it
                    // does NOT trip react-hooks/refs the way reading nodeRefs.current inside the
                    // render body to build/cache a callback would.
                    const nodeRef = (node: Konva.Node | null) => {
                      if (node) nodeRefs.current.set(obj.id, node);
                      else nodeRefs.current.delete(obj.id);
                    };
                    if (obj.type === "image" || obj.type === "qr") {
                      return (
                        <DesignImageNode
                          key={obj.id}
                          obj={obj}
                          box={box}
                          interactive={interactive}
                          onSelect={() => onSelect(obj.id)}
                          onCommit={(patch) => onCommitObject(obj.id, patch)}
                          onDragMove={(x, y, w, h) => snapDrag(obj.id, x, y, w, h)}
                          onDragEnd={clearGuides}
                          nodeRef={nodeRef as (node: Konva.Image | null) => void}
                          onClickSwitch={onClickSwitch}
                          onMounted={bumpNodeVersion}
                        />
                      );
                    }
                    if (obj.type === "shape") {
                      return (
                        <ShapeNode
                          key={obj.id}
                          obj={obj}
                          box={box}
                          interactive={interactive}
                          onSelect={() => onSelect(obj.id)}
                          onCommit={(patch) => onCommitObject(obj.id, patch)}
                          onDragMove={(x, y, w, h) => snapDrag(obj.id, x, y, w, h)}
                          onDragEnd={clearGuides}
                          nodeRef={nodeRef}
                          onClickSwitch={onClickSwitch}
                        />
                      );
                    }
                    return (
                      <DesignTextNode
                        key={obj.id}
                        obj={obj}
                        box={box}
                        interactive={interactive}
                        onSelect={() => onSelect(obj.id)}
                        onCommit={(patch) => onCommitObject(obj.id, patch)}
                        onEditRequest={() => onEditRequest(obj.id)}
                        onDragMove={(x, y, w, h) => snapDrag(obj.id, x, y, w, h)}
                        onDragEnd={clearGuides}
                        nodeRef={nodeRef}
                        onClickSwitch={onClickSwitch}
                      />
                    );
                  })}
                </Group>
              );
            })}
            {!readOnly && (
              <Transformer
                ref={transformerRef}
                rotateEnabled
                anchorSize={12}
                anchorCornerRadius={6}
                borderStroke="#D41414"
                anchorStroke="#D41414"
                anchorFill="#ffffff"
                // Subtle rotation snapping (Section 2): catches near the 8 common angles within a
                // few degrees rather than fighting every small manual adjustment — Konva's own
                // rotationSnapTolerance is exactly this "small threshold" behaviour built in.
                rotationSnaps={[0, 45, 90, 135, 180, 225, 270, 315]}
                rotationSnapTolerance={3}
                flipEnabled={false}
                keepRatio={selectedIsQr}
                enabledAnchors={selectedIsQr ? ["top-left", "top-right", "bottom-left", "bottom-right"] : undefined}
                // Floor on both axes: without this, dragging a corner handle toward zero could
                // shrink an image/shape to ~0px, making it invisible AND unselectable on canvas
                // (it only remained reachable via the Layers panel), and any object saved with a
                // near-zero width/height would later divide-by-zero in Inspector's Fit/Fill
                // buttons (1 / normalizedWidth → Infinity/NaN written back into state).
                boundBoxFunc={(oldBox, newBox) => (Math.abs(newBox.width) < 10 || Math.abs(newBox.height) < 10 ? oldBox : newBox)}
                onTransformStart={(e) => {
                  const node = e.target;
                  const pos = node.getAbsolutePosition();
                  setRotateReadout({ x: pos.x, y: pos.y, deg: normalizeDeg(node.rotation()) });
                }}
                onTransform={(e) => {
                  const node = e.target;
                  const pos = node.getAbsolutePosition();
                  setRotateReadout({ x: pos.x, y: pos.y, deg: normalizeDeg(node.rotation()) });
                }}
                onTransformEnd={() => setRotateReadout(null)}
              />
            )}
            {rotateReadout && (
              <Label x={rotateReadout.x} y={rotateReadout.y - 32} listening={false}>
                <Tag fill="#171412" cornerRadius={5} />
                <KonvaText text={`${rotateReadout.deg}°`} fontSize={12} fontStyle="700" fill="#ffffff" padding={5} />
              </Label>
            )}
          </Layer>
        </Stage>

        {/* Round 4B Phase 5: a Mode B/C surface must stay clearly labeled wherever it's shown, not
            just while actively editing — a customer confirming a design at Review/Preview is
            exactly when "never represent this as an accurate physical proof" matters most. An
            explicit `studioMode` therefore renders the badge even when `readOnly`; the original
            editor-only behavior is unchanged for any caller that hasn't passed one. */}
        {(studioMode || !readOnly) && (
          <p
            className={cn(
              "pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 rounded-full px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-white",
              placementPreview ? "bg-orange/90" : "bg-ink-950/80",
            )}
          >
            {studioMode ? STUDIO_MODE_BADGE[studioMode] : placementPreview ? "Placement Preview" : "Print area"}
          </p>
        )}

        {!readOnly && editingObj && activeGeometry && (
          <EditingTextOverlay
            editingObj={editingObj}
            box={activeGeometry.box}
            groupCenterX={activeGeometry.groupCenterX}
            groupCenterY={activeGeometry.groupCenterY}
            rotationDeg={activeGeometry.rotationDeg}
            scale={scale}
            onEditCommit={onEditCommit}
          />
        )}
      </div>
    </div>
  );
}
