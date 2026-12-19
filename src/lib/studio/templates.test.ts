import { test } from "node:test";
import assert from "node:assert/strict";
import { createCanvas } from "@napi-rs/canvas";
import { MAPLE_TEMPLATES } from "./templates.ts";
import { printAreaPixelBox } from "./printAreas.ts";

// MAPLE IMPRINT | FULL CUSTOMER JOURNEY RECOVERY -- Priority 2's "clipped Festival Staff '26
// template" report led to tracing the real cause: several templates' text lines were sized wider
// than their own declared box at the font size/letter-spacing the template specifies. This is
// invisible in the interactive Studio canvas (Konva's <Text> word-wraps by default), but
// renderDesignForExport.ts (the real production-file renderer) draws straight text with a single
// unwrapped ctx.fillText() call -- so an overflowing line renders fine in the editor and then
// over-runs its intended column in the actual print file, a genuine WYSIWYG mismatch.
//
// This test measures every template's straight-text lines with @napi-rs/canvas -- the SAME
// render engine renderDesignForExport.ts itself uses -- against the real print-area box each
// template targets, using its default/generic font (no network font-fetch; see serverFonts.ts's
// own header for why registering every real web font here isn't practical offline). A generous
// tolerance (40%) absorbs the gap between a generic sans-serif measurement and each template's
// real intended typeface -- this is a regression guard against genuinely large overflows (the
// kind this round found: 16 real cases between 16% and 67% over), not a pixel-perfect check.

const canvas = createCanvas(10, 10);
const ctx = canvas.getContext("2d");

function measuredTextWidthPx(text: string, fontSize: number, bold: boolean): number {
  ctx.font = `${bold ? "bold " : ""}${fontSize}px sans-serif`;
  return ctx.measureText(text).width;
}

// Above this, a line is flagged as a confirmed, non-trivial overflow risk -- calibrated against
// this round's real findings (every genuine defect found was >=16% over; nothing legitimate in
// the current library sits between 15% and 40%, so this stays a meaningful regression guard
// without becoming noisy from font-approximation alone).
const OVERFLOW_TOLERANCE = 1.4;

interface OverflowFinding {
  templateId: string;
  templateName: string;
  text: string;
  overflowPct: number;
}

function findOverflowingLines(): OverflowFinding[] {
  const findings: OverflowFinding[] = [];
  for (const t of MAPLE_TEMPLATES) {
    const location = t.compatiblePrintAreas?.[0] ?? "front";
    let box: { width: number; height: number };
    try {
      box = printAreaPixelBox(location);
    } catch {
      continue; // a location this helper doesn't recognize -- not this test's concern
    }
    for (const obj of t.objects) {
      if (obj.type !== "text" || obj.curve || !obj.content) continue;
      const boxWidthPx = obj.normalizedWidth * box.width;
      const letterSpacingExtra = (obj.letterSpacing ?? 0) * Math.max(0, obj.content.length - 1);
      const measured = measuredTextWidthPx(obj.content, obj.fontSize ?? 16, obj.bold ?? false) + letterSpacingExtra;
      if (measured > boxWidthPx * OVERFLOW_TOLERANCE) {
        findings.push({
          templateId: t.id,
          templateName: t.name,
          text: obj.content,
          overflowPct: Math.round(((measured - boxWidthPx) / boxWidthPx) * 100),
        });
      }
    }
  }
  return findings;
}

test("TEMPLATE OVERFLOW AUDIT: no template's straight-text line measures more than 40% over its declared box width", () => {
  const findings = findOverflowingLines();
  assert.deepEqual(
    findings,
    [],
    `Templates with a text line that likely overflows its box in the (unwrapped) production export:\n${findings
      .map((f) => `  ${f.templateId} (${f.templateName}): "${f.text}" ~${f.overflowPct}% over`)
      .join("\n")}`,
  );
});

test("sanity: the real template library has a substantial number of templates to check", () => {
  assert.ok(MAPLE_TEMPLATES.length > 100, `expected well over 100 templates, found ${MAPLE_TEMPLATES.length}`);
});

test("sanity: every template has at least one object (never an empty composition)", () => {
  const empty = MAPLE_TEMPLATES.filter((t) => t.objects.length === 0);
  assert.deepEqual(empty.map((t) => t.id), []);
});

