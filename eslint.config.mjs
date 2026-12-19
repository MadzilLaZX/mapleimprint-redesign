import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Dev-only QA/tooling scripts, not part of the shipped app.
    "scripts/**",
    // Generated Playwright output (gitignored, but ESLint doesn't know that) -- its HTML
    // reporter bundles minified vendor JS that otherwise gets linted as if it were source,
    // producing thousands of false positives any time these exist locally after a test run.
    "playwright-report/**",
    "test-results/**",
  ]),
]);

export default eslintConfig;
