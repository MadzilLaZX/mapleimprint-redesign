// Activation gate for the durable, cross-instance postage-purchase claim
// (chitChatsPostagePurchaseClaim.ts) -- defaults OFF. Deliberately SEPARATE from
// CHIT_CHATS_POSTAGE_PURCHASE_ENABLED (chitChatsPostagePurchaseGate.ts), which controls whether a
// real Chit Chats buy call can ever happen at all -- that gate stays off regardless of this one.
// This gate only controls whether `purchasePostageForOrder` additionally durably claims the order
// via migration 019's columns (not applied to any real Supabase project yet) before attempting a
// purchase, instead of relying solely on the existing same-process lock + GET-status preflight.
// Safe to enable before the migration lands: `purchasePostageForOrder` only consults the claim
// store when this reads true, and the real purchase path stays unreachable regardless as long as
// CHIT_CHATS_POSTAGE_PURCHASE_ENABLED remains off.
export function isPostagePurchaseClaimEnabled(): boolean {
  return process.env.POSTAGE_PURCHASE_DURABLE_CLAIM_ENABLED?.trim().toLowerCase() === "true";
}
