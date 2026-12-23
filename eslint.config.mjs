import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // This codebase already has an established, deliberate convention (34 instances, checked
      // directly -- catalogue-engine connector templates, test mocks, and a handful of real
      // interface-required-but-unused params like computeQuote.ts's `_designSnapshot`) of
      // prefixing an intentionally-unused parameter with `_` rather than deleting it, since the
      // signature itself is fixed by an interface/callback contract. eslint-config-next's default
      // doesn't recognize that prefix, so every one of those correctly-written parameters warned
      // anyway. Recognizing the convention eliminates that permanent noise without renaming a
      // single existing variable or touching the many files that already follow it correctly.
      "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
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
