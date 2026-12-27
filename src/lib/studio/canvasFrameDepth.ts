/** Round 4B Phase 4/5: real, disclosed canvas frame finishes from wallArtsCatalog.ts's own
 *  canvasPrintOptions.frames -- never invented. "Unframed" intentionally maps to null (no frame
 *  mesh at all). Kept in its own dependency-free file (no three.js/WebGL import) so it can be
 *  imported normally from StudioClient.tsx without pulling the lazy, ssr:false Flat3DPreview
 *  module's heavy dependencies into the main bundle. */
const CANVAS_FRAME_COLORS: Record<string, string> = {
  "Black Frame": "#171412",
  "White Frame": "#F5F2EA",
  "Natural Wood Frame": "#B98350",
};

/** Parses the customer's own selected depth/frame back out of the DesignProjectRecord's
 *  `colourName` label (CanvasPrintConfigurator.tsx builds it as `${size} · ${depth} · ${frame}`)
 *  -- the only place this choice currently lives; Studio's create-project schema has no separate
 *  structured depth/frame field. Best-effort string matching against the real, known option
 *  labels (never a fabricated guess): returns null for anything that doesn't match, so an
 *  unrecognized/missing label just renders with no frame/generic depth, same as before this
 *  round's visualization work. */
export function parseCanvasFrameAndDepth(colourName: string | null | undefined): { frameColor: string | null; depthIn: number | null } {
  if (!colourName) return { frameColor: null, depthIn: null };
  let frameColor: string | null = null;
  for (const [label, color] of Object.entries(CANVAS_FRAME_COLORS)) {
    if (colourName.includes(label)) {
      frameColor = color;
      break;
    }
  }
  const depthMatch = colourName.match(/(\d+(?:\.\d+)?)"\s*(?:Slim|Gallery)?\s*Depth/i);
  const depthIn = depthMatch ? Number(depthMatch[1]) : null;
  return { frameColor, depthIn };
}

/** Splits the real colourName label CanvasPrintConfigurator.tsx builds
 *  (`${size} · ${depth} · ${frame}`, see its own `configLabel`) back into its three segments, so
 *  CanvasOptionsEditor can show the customer's current depth/frame selection without re-deriving
 *  it from scratch. Segment 0 (size) is never touched by the editor -- changing size changes the
 *  real print-area dimensions baked into the project at creation, out of scope for this
 *  non-destructive depth/frame-only control (see Phase 4's acceptance-doc note). */
export function splitCanvasColourName(colourName: string): { size: string; depth: string; frame: string } {
  const [size = "", depth = "", frame = ""] = colourName.split(" · ");
  return { size, depth, frame };
}

/** Rebuilds the colourName label with a new depth/frame, preserving the original size segment
 *  exactly (see splitCanvasColourName's comment on why size is never touched here). */
export function buildCanvasColourName(colourName: string, next: { depth: string; frame: string }): string {
  const { size } = splitCanvasColourName(colourName);
  return [size, next.depth, next.frame].filter(Boolean).join(" · ");
}
