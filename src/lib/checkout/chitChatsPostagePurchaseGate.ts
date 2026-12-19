// Explicit activation gate for real Chit Chats postage purchasing (PATCH /shipments/{id}/buy) --
// defaults OFF. The real adapter in chitChatsPostagePurchase.ts is fully implemented against the
// confirmed API contract, but Chit Chats has no sandbox: the only reachable account is a real one,
// and a successful call spends real money. This gate is the one thing standing between "code that
// could purchase postage" and "code that actually will" -- it must never default to enabled, and
// flipping it is a deliberate, owner-approved, in-the-moment decision, not a deploy-time default.
//
// Same case/whitespace-tolerant comparison as checkoutKillSwitch.ts's isCheckoutDisabled(), and for
// the same reason: this is set by hand in an env var, and an operator typo ("TRUE", a trailing
// space) must never accidentally leave real purchasing OFF when someone believes they turned it ON
// -- or, in the opposite and far more dangerous direction, must never accidentally read as ON from
// an unrelated truthy-looking value. Only the exact normalized string "true" enables it.
export function isChitChatsPostagePurchaseEnabled(): boolean {
  return process.env.CHIT_CHATS_POSTAGE_PURCHASE_ENABLED?.trim().toLowerCase() === "true";
}

export class ChitChatsPostagePurchaseDisabledError extends Error {
  constructor(
    message = "Real postage purchasing is disabled. This is a deliberate default -- enabling it requires explicit, in-the-moment owner approval (see docs/shipping-configuration.md).",
  ) {
    super(message);
    this.name = "ChitChatsPostagePurchaseDisabledError";
  }
}
