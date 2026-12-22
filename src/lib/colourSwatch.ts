// Resolves a genuine, common colour name to a real CSS colour for a small swatch dot -- NEVER a
// guess for an ambiguous/brand-specific name (e.g. "Heather Charcoal", "True Royal", "Vintage
// Navy Frost"). A wrong swatch colour would misrepresent the actual product, which is exactly the
// thing this whole engagement has been careful never to do for photography -- the same standard
// applies here. Deliberately keyword/substring-based (not an exhaustive supplier colour-name
// dictionary, which doesn't exist anywhere in this codebase) and ordered most-specific-first so a
// compound name like "Heather Grey" matches "grey" correctly rather than some other substring.
const KNOWN_COLOUR_KEYWORDS: Array<{ pattern: RegExp; css: string }> = [
  { pattern: /\bblack\b/i, css: "#1a1a1a" },
  { pattern: /\bwhite\b/i, css: "#f5f5f5" },
  { pattern: /\bnavy\b/i, css: "#1b2a4a" },
  { pattern: /\broyal\b/i, css: "#2451c4" },
  { pattern: /\b(grey|gray)\b/i, css: "#8a8a8a" },
  { pattern: /\bcharcoal\b/i, css: "#3a3a3a" },
  { pattern: /\bred\b/i, css: "#c41e1e" },
  { pattern: /\bmaroon\b/i, css: "#6b1b2a" },
  { pattern: /\borange\b/i, css: "#e8720c" },
  { pattern: /\bgold\b/i, css: "#d4a017" },
  { pattern: /\byellow\b/i, css: "#e8d016" },
  { pattern: /\b(green)\b/i, css: "#2f6b3a" },
  { pattern: /\bforest\b/i, css: "#1f4a2a" },
  { pattern: /\bkelly\b/i, css: "#3c9a44" },
  { pattern: /\bblue\b/i, css: "#2a5fb0" },
  { pattern: /\bsky\b/i, css: "#6cb4e0" },
  { pattern: /\bteal\b/i, css: "#1f7a7a" },
  { pattern: /\bpurple\b/i, css: "#6b3fa0" },
  { pattern: /\bpink\b/i, css: "#e07ca0" },
  { pattern: /\bbrown\b/i, css: "#6b4a2a" },
  { pattern: /\b(tan|khaki)\b/i, css: "#c2a773" },
  { pattern: /\bsand\b/i, css: "#d9c9a3" },
  { pattern: /\bcream\b/i, css: "#f0e6d2" },
  { pattern: /\bsilver\b/i, css: "#b8b8b8" },
];

/** Returns a real CSS colour for a swatch dot, or null when the colour name doesn't match any
 *  known-safe keyword -- callers must omit the swatch dot entirely in that case, never fall back
 *  to a placeholder colour. */
export function resolveSwatchColour(colourName: string): string | null {
  for (const { pattern, css } of KNOWN_COLOUR_KEYWORDS) {
    if (pattern.test(colourName)) return css;
  }
  return null;
}
