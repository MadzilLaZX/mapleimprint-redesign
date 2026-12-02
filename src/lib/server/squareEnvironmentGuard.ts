/** Cross-checks Vercel's own deployment context against the manually-set
 *  NEXT_PUBLIC_SQUARE_ENVIRONMENT, so the two can never silently disagree. Unlike
 *  NEXT_PUBLIC_SUPABASE_URL (a full connection string, trivially distinguishable by project id),
 *  Square's environment is just the string "sandbox" or "production" -- a human typo in Vercel's
 *  dashboard would otherwise go completely undetected until either a real customer's payment
 *  silently does nothing (Production stuck on Sandbox) or test/Preview traffic charges a real card
 *  (Preview accidentally pointed at Production). `vercelEnv`/`squareEnv` are passed in rather than
 *  read directly so this stays a pure, unit-testable function -- see squareClient.ts for the real
 *  env-reading caller.
 *
 *  Deliberately permissive when `vercelEnv` is undefined (plain local `next dev`, never deployed
 *  through Vercel at all) -- local development legitimately uses either Square environment and
 *  there is no deployment context to cross-check it against. */
export function refuseIfSquareEnvironmentMismatchesDeploymentContext(
  vercelEnv: string | undefined,
  squareEnv: string | undefined,
): void {
  if (vercelEnv === "production" && squareEnv !== "production") {
    throw new Error(
      `VERCEL_ENV is "production" but NEXT_PUBLIC_SQUARE_ENVIRONMENT is "${squareEnv}", not ` +
        `"production". Refusing to process payments -- this would otherwise leave Production ` +
        `silently charging nothing against Square's Sandbox API.`,
    );
  }
  if (vercelEnv && vercelEnv !== "production" && squareEnv === "production") {
    throw new Error(
      `VERCEL_ENV is "${vercelEnv}" (not Production) but NEXT_PUBLIC_SQUARE_ENVIRONMENT is ` +
        `"production". Refusing to process payments -- this would otherwise let test/Preview ` +
        `traffic charge a REAL card against Square's live API.`,
    );
  }
}
