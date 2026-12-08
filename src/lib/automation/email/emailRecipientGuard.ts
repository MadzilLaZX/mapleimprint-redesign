/** Fail-closed recipient gate for sendEmail(), the one choke point every notification (customer
 *  confirmation, owner alert, order/fulfillment update) already funnels through. Preview now has
 *  real Resend credentials configured, so without this gate, anyone submitting the live quote/
 *  contact form -- or a staff member testing order fulfillment -- on the Preview deployment with
 *  ANY email address would trigger a real, deliverable email to that address. Mirrors
 *  squareEnvironmentGuard.ts's pattern (vercelEnv passed in, not read directly, so this stays a
 *  pure unit-testable function) but returns a boolean rather than throwing, since sendEmail()
 *  itself must never throw -- a blocked send is reported the same way an unconfigured Resend
 *  client already is (return false, log, move on).
 *
 *  An unset or empty allowlist blocks ALL recipients outside Production -- same "never defaulted/
 *  invented" convention as CHIT_CHATS_TEST_* (docs/environment-variable-matrix.md). Permissive
 *  when vercelEnv is undefined (plain local `next dev`): no deployment context to gate against,
 *  and a local developer deliberately testing with their own inbox is the expected use. */
export function isRecipientApprovedForEnvironment(
  vercelEnv: string | undefined,
  to: string,
  allowlist: string | undefined,
): boolean {
  if (!vercelEnv || vercelEnv === "production") return true;
  const approved = (allowlist ?? "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  return approved.includes(to.trim().toLowerCase());
}
