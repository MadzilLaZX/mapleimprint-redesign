/** `fetch()` rejects with a `TypeError` specifically when the request never reaches a server at
 *  all (offline, DNS failure, connection refused) -- its message is a raw, technical string
 *  ("Failed to fetch" in Chrome, "NetworkError when attempting to fetch resource." in Firefox,
 *  "Load failed" in Safari) that means nothing to a customer who just lost their connection.
 *  Every deliberate error this codebase throws (`throw new Error("Enter a valid email address.")`,
 *  server-provided `json.error` strings, etc.) is a plain `Error`, never a `TypeError`, so this
 *  never swallows a real, customer-relevant message -- only the browser's own raw network-failure
 *  text, found live during UAT (QuoteWizard showed "Failed to fetch" verbatim when offline).
 *
 *  `SyntaxError` is the second raw-browser-text case this guards against: `await res.json()` on a
 *  response whose body is empty or not valid JSON throws exactly this (message literally
 *  "Unexpected end of JSON input" in Chrome) -- confirmed in production, 2026-12-19, as the exact
 *  customer-visible text when a required server environment variable is missing and a route
 *  crashes before it can write a JSON error body. Distinct wording from the network case: this is
 *  a server/configuration problem, not something the customer's own connection caused. */
export function friendlyErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof TypeError) {
    return "Couldn't reach the server. Check your internet connection and try again.";
  }
  if (err instanceof SyntaxError) {
    return "Something went wrong on our end. Please try again in a moment.";
  }
  return err instanceof Error ? err.message : fallback;
}
