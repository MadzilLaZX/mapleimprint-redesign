// Round 5C Phase 7: prints one markdown table row for a single Lighthouse JSON report. Takes the
// URL path, form factor, and report path as argv (never string-interpolated into a JS source
// string), so a URL containing characters that are special in JS string literals (an apostrophe,
// for instance -- encodeURIComponent deliberately does not escape "'", so a real product name
// like "Men's Pro-Lock..." produces a real, valid, unescaped apostrophe in the URL) can never
// break this the way it broke the original inline `node -e "...${path}..."` version.
import { readFileSync } from "node:fs";

const [, , path, formFactor, reportJsonPath, runIndex] = process.argv;
// runIndex is optional -- omitted entirely (not even an empty column) when a caller doesn't pass
// it, so this script's output stays identical for any existing caller that predates the Round 6
// Phase 4 multi-run/median support added to lighthouse.yml.
const runLabel = runIndex ?? null;

function pct(category) {
  return category ? Math.round(category.score * 100) : "n/a";
}

let row;
try {
  const report = JSON.parse(readFileSync(reportJsonPath, "utf8"));
  const c = report.categories;
  const a = report.audits;
  row = [
    path,
    formFactor,
    ...(runLabel !== null ? [runLabel] : []),
    pct(c.performance),
    pct(c.accessibility),
    pct(c["best-practices"]),
    pct(c.seo),
    a["largest-contentful-paint"]?.displayValue ?? "n/a",
    a["cumulative-layout-shift"]?.displayValue ?? "n/a",
    a["total-blocking-time"]?.displayValue ?? "n/a",
  ];
} catch {
  row = [path, formFactor, ...(runLabel !== null ? [runLabel] : []), "FAILED", "FAILED", "FAILED", "FAILED", "-", "-", "-"];
}

console.log(`| ${row.join(" | ")} |`);
