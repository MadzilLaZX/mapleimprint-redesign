// Incident-response circuit breaker for /api/checkout/pay -- the one route that actually moves
// money. Reading an env var is the only mechanism simple enough to trust during an incident, but
// it means flipping CHECKOUT_DISABLED in Vercel's dashboard requires a redeploy to take effect
// (Vercel bakes env vars into each deployment's serverless function at build time) -- NOT instant.
// Documented as a real limitation in docs/final-production-launch-package.md's rollback section,
// not glossed over as a live toggle.

export const CHECKOUT_DISABLED_MESSAGE =
  "Checkout is temporarily unavailable. Please try again shortly, or contact us if this persists.";

export function isCheckoutDisabled(): boolean {
  return process.env.CHECKOUT_DISABLED === "true";
}
