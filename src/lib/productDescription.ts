/** A small, explicit list of known supplier-feed text artifacts -- raw copy that lost a sentence
 *  break during the supplier's own export, not something Maple Imprint authored. Found via
 *  real-browser PDP review 2026-12-24: the adidas Men's Performance Polo's description read
 *  "...lightweight fabricEmbroidery decoration should be performed..." with two sentences run
 *  together. Deliberately a narrow, known substitution rather than a generic "insert a space
 *  before any capital letter" heuristic -- the generated catalogue has ~128k lowercase-letter
 *  immediately followed by uppercase-letter occurrences industry-wide (JSON key fragments,
 *  legitimate brand/material camelCase, CRLF line-ending artifacts), and a blind regex would risk
 *  corrupting untested, unrelated product copy across the catalogue. Add further entries here only
 *  once each is individually confirmed by reading the real rendered description. */
const KNOWN_SUPPLIER_TEXT_FIXES: [pattern: RegExp, replacement: string][] = [
  [/fabricEmbroidery decoration/g, "fabric. Embroidery decoration"],
];

export function sanitizeProductDescription(description: string): string {
  return KNOWN_SUPPLIER_TEXT_FIXES.reduce((text, [pattern, replacement]) => text.replace(pattern, replacement), description);
}
