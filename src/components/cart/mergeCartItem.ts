import type { CartItem } from "./CartProvider";

/**
 * Pure cart-add logic, extracted out of CartProvider's addItem() (MAPLE IMPRINT | FULL CUSTOMER
 * JOURNEY RECOVERY) so it can be regression-tested directly -- CartProvider.tsx itself can't be
 * exercised by this project's plain `node --test` runner (it rejects .tsx), but the actual merge
 * decision (which line an incoming add should combine into, vs. start a new one) is pure data
 * logic with no React/DOM dependency at all, and is exactly the piece most likely to silently
 * misbehave (e.g. merging two genuinely different designs of the same garment, or losing a size's
 * quantity on merge).
 *
 * Matching is by `id` alone, by design: every real caller (ProductCustomizer, StudioClient,
 * BundleConfigurator) already builds `id` to encode everything that makes two lines the SAME
 * purchasable thing -- product+colour for a blank, `studio-${designProjectId}` for a custom design
 * -- so two different designs of the identical garment/colour always get different ids and are
 * never merged here, and a blank re-added with the same colour always correctly combines.
 */
export function mergeCartItem(prev: CartItem[], item: Omit<CartItem, "quantity">, qty: number): CartItem[] {
  const existingIndex = prev.findIndex((i) => i.id === item.id);
  if (existingIndex === -1) return [...prev, { ...item, quantity: qty }];

  return prev.map((i, idx) => {
    if (idx !== existingIndex) return i;
    // Merge per-size quantities (same colour/product re-configured) rather than losing the
    // original breakdown — sizes in common get summed, new sizes get appended. Each entry is its
    // OWN copy (not just the outer array) -- `[...arr]` alone still shares each {size, qty}
    // object by reference, so mutating a matched entry's `qty` in place was silently mutating the
    // PREVIOUS cart line's own data too (confirmed by a real regression test this round: the
    // original line's sizeBreakdown changed after a merge that was only supposed to produce a new
    // line, never touch the old one).
    const mergedSizes = item.sizeBreakdown ? (i.sizeBreakdown ?? []).map((s) => ({ ...s })) : i.sizeBreakdown;
    if (item.sizeBreakdown && mergedSizes) {
      for (const incoming of item.sizeBreakdown) {
        const match = mergedSizes.find((s) => s.size === incoming.size);
        if (match) match.qty += incoming.qty;
        else mergedSizes.push({ ...incoming });
      }
    }
    return { ...i, quantity: i.quantity + qty, sizeBreakdown: mergedSizes ?? item.sizeBreakdown };
  });
}
