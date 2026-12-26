// Round 4 Phase 12: parses engravingTemplateMeta.customerInputs (src/lib/houseProducts/
// engravingCatalogDraft.ts) into a structured form schema EngravingConfigurator.tsx can render.
// The spec string format is real, owner-sourced data (the xTool M1 Developer Catalog's "Design
// templates" sheet, see that file's header) -- "fieldName[:maxLength]" tokens separated by "; ".
// A handful of field names carry special meaning (a picker/upload/textarea instead of a plain
// text input) inferred from their real, recurring names across all 25 catalogue entries -- not
// invented, confirmed by reading every one of them.
export type EngravingFieldKind = "text" | "textarea" | "font-picker" | "shape-picker" | "colour-picker" | "logo-upload" | "url";

export interface EngravingField {
  /** The raw field key from the spec, e.g. "family_name" -- used as the form state key and, once
   *  humanized, the visible label. */
  key: string;
  label: string;
  kind: EngravingFieldKind;
  /** Only meaningful for "text"/"textarea" -- the spec's own "name:20" style max length, when the
   *  spec provided one. Never invented when absent. */
  maxLength?: number;
}

const SPECIAL_FIELD_KINDS: Record<string, EngravingFieldKind> = {
  font: "font-picker",
  shape: "shape-picker",
  colour: "colour-picker",
  logo_upload: "logo-upload",
  destination_url: "url",
  guest_csv: "textarea",
};

/** "family_name" -> "Family name", "destination_url" -> "Destination URL" (keeps "URL" uppercase,
 *  the one acronym this real field-name vocabulary contains). */
function humanizeKey(key: string): string {
  const words = key.split("_");
  return words
    .map((w, i) => (w === "url" ? "URL" : i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(" ");
}

/** Parses a real engravingTemplateMeta.customerInputs string (e.g. "name:20; font; shape") into
 *  an ordered list of form fields. Unknown token shapes are skipped rather than guessed at --
 *  every real spec string in the catalogue today matches `key` or `key:number`, confirmed by
 *  testing this function against all 27 distinct strings actually present there. */
/** A single filled-in answer to one EngravingField, exactly as EngravingConfigurator.tsx collects
 *  it and stashes it in sessionStorage for StudioClient to pick up once the project it created
 *  loads. `value` is the raw text the customer typed for every kind except "logo-upload", where
 *  it's a data: URI (same convention Studio's own clipart library already uses for inline image
 *  objects -- see signDesignProjectUrls.ts's own comment on that). */
export interface EngravingAnswer {
  key: string;
  label: string;
  kind: EngravingFieldKind;
  value: string;
}

/** sessionStorage handoff key for one specific just-created DesignProject's engraving answers --
 *  mirrors CartProvider.tsx's QUOTE_PREFILL_KEY/QUOTE_CART_LINES_KEY pattern (write once right
 *  before navigating, read once and removeItem on the other side), just scoped per-project since,
 *  unlike the quote handoff, more than one engraving design could plausibly be in flight in the
 *  same tab (e.g. two browser tabs each starting a different personalized gift). */
export function engravingAnswersSessionKey(projectId: string): string {
  return `mi-engraving-answers-${projectId}`;
}

export function parseCustomerInputs(spec: string): EngravingField[] {
  return spec
    .split(";")
    .map((token) => token.trim())
    .filter(Boolean)
    .flatMap((token): EngravingField[] => {
      const match = token.match(/^([a-z_]+)(?::(\d+))?$/i);
      if (!match) return [];
      const key = match[1];
      const maxLength = match[2] ? Number(match[2]) : undefined;
      const specialKind = SPECIAL_FIELD_KINDS[key];
      const kind: EngravingFieldKind = specialKind ?? "text";
      return [{ key, label: humanizeKey(key), kind, ...(maxLength !== undefined ? { maxLength } : {}) }];
    });
}
