import type { SupabaseClient } from "@supabase/supabase-js";
import { loadDesignProjectRecord } from "@/lib/studio/loadProjectRecord";
import { getProduct } from "@/lib/products";
import { calculateCustomizePrice } from "@/lib/studio/pricing";
import type { SizeQty, PricingSnapshot } from "@/lib/studio/types";

export type ReviseResult = { ok: true; id: string } | { ok: false; status: number; error: string };

/** Recomputes a real PricingSnapshot at the CURRENT authoritative rate for a revised quantity --
 *  never reuses the old frozen snapshot's numbers, which could be stale (a chart update, a
 *  catalogue price change). Only covers the apparel/headwear/mug-chart family today
 *  (calculateCustomizePrice's own scope) -- the one family that actually reaches CartView as a
 *  real-priced CUSTOM pay-cart line (drinkware/canvas-print/bundle-designable products are all
 *  requiresQuote:true in StudioClient, so they never reach the pay-cart to begin with; see
 *  reviseDesignProject's own header comment). Returns null, not a guess, for anything else. */
function recomputePricingSnapshot(
  record: Awaited<ReturnType<typeof loadDesignProjectRecord>>["record"],
  totalQuantity: number,
): PricingSnapshot | null {
  if (!record) return null;
  const product = getProduct(record.categorySlug, record.subcategorySlug, record.productSlug);
  if (!product) return null;
  const printLocationsCount = Math.max(1, record.sides.filter((s) => s.objects.length > 0).length);
  const breakdown = calculateCustomizePrice(product, totalQuantity, printLocationsCount);
  if (!breakdown) return null;
  return {
    unitBasePrice: breakdown.blankUnitPrice,
    designFee: breakdown.designFee,
    chartFirstLocationCost: breakdown.chartFirstLocationCost,
    chartAdditionalLocationCost: breakdown.chartAdditionalLocationCost,
    quantity: totalQuantity,
    total: breakdown.total,
    printRuleVersion: product.printRuleVersion,
  };
}

/** Clones a frozen, not-yet-ordered DesignProject into a new editable draft with a revised
 *  quantity/size breakdown, copying every existing side/object (artwork) unchanged -- Round 5
 *  Phase 1/5's "change customized cart quantity without destroying the design." The OLD frozen
 *  project is never touched, mutated or deleted ("preserve the previously approved design until
 *  the replacement has been successfully saved") -- CartView.tsx's "Revise" button only removes
 *  the old cart line once the NEW design has itself been successfully re-approved, which is the
 *  cart-replacement step this function has no part in.
 *
 * Refuses (409) if ANY real MapleOrderLine already references this designProjectId -- i.e. the
 * design has genuinely been submitted/paid for already, not merely frozen-and-sitting-in-a-
 * browser's-local-cart (cart state lives in localStorage, never the database, until checkout
 * actually creates an order -- see CartProvider.tsx). "Do not mutate previously submitted
 * orders" is the one hard line this entire feature exists around; this function only ever
 * INSERTs a new row, never updates the old one, so even a bug here can't retroactively alter a
 * real order. */
export async function reviseDesignProject(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any, any, any>,
  sessionToken: string,
  id: string,
  revision: { totalQuantity: number; sizeBreakdown: SizeQty[] },
): Promise<ReviseResult> {
  if (!Number.isInteger(revision.totalQuantity) || revision.totalQuantity < 1) {
    return { ok: false, status: 400, error: "Invalid quantity." };
  }
  if (!revision.sizeBreakdown || revision.sizeBreakdown.length === 0) {
    return { ok: false, status: 400, error: "Choose at least one size." };
  }
  const sizeBreakdownTotal = revision.sizeBreakdown.reduce((sum, s) => sum + s.qty, 0);
  if (sizeBreakdownTotal !== revision.totalQuantity) {
    return { ok: false, status: 400, error: "Quantity doesn't match the size breakdown." };
  }

  const { record, error: loadError } = await loadDesignProjectRecord(supabase, id);
  if (loadError) return { ok: false, status: 502, error: "Couldn't load your design." };
  if (!record) return { ok: false, status: 404, error: "Design not found." };
  if (record.status !== "ordered") {
    return { ok: false, status: 422, error: "Only an approved design can be revised." };
  }

  const { data: existingOrderLine, error: orderLineError } = await supabase
    .from("MapleOrderLine")
    .select("id")
    .eq("designProjectId", id)
    .limit(1)
    .maybeSingle();
  if (orderLineError) {
    console.error("[studio] revise order-line check failed:", orderLineError);
    return { ok: false, status: 502, error: "Couldn't verify your design's order status." };
  }
  if (existingOrderLine) {
    return {
      ok: false,
      status: 409,
      error: "This design is already part of a submitted order and can't be revised here — please contact us to make changes.",
    };
  }

  const pricingSnapshot = recomputePricingSnapshot(record, revision.totalQuantity);
  if (!pricingSnapshot) {
    return {
      ok: false,
      status: 422,
      error: "This product's pricing can't be automatically revised — please remove this item and start a new design, or contact us.",
    };
  }

  const { data: newProject, error: insertError } = await supabase
    .from("DesignProject")
    .insert({
      ownerSession: sessionToken,
      productSlug: record.productSlug,
      categorySlug: record.categorySlug,
      subcategorySlug: record.subcategorySlug,
      productName: record.productName,
      brandName: record.brandName,
      colourName: record.colourName,
      sizeBreakdown: revision.sizeBreakdown,
      totalQuantity: revision.totalQuantity,
      productTemplateVersion: record.productTemplateVersion,
      pricingSnapshot,
      mockupImages: record.mockupImages,
    })
    .select("id")
    .single();
  if (insertError || !newProject) {
    console.error("[studio] revise create project failed:", insertError);
    return { ok: false, status: 502, error: "Couldn't start your revision. Please try again." };
  }

  for (const side of record.sides) {
    const { data: newSide, error: sideError } = await supabase
      .from("DesignSide")
      .insert({
        designProjectId: newProject.id,
        sideType: side.sideType,
        printAreaWidth: side.printAreaWidth,
        printAreaHeight: side.printAreaHeight,
      })
      .select("id")
      .single();
    if (sideError || !newSide) {
      console.error("[studio] revise copy side failed:", sideError);
      return { ok: false, status: 502, error: "Couldn't copy your existing artwork. Please try again." };
    }
    if (side.objects.length === 0) continue;

    const objectRows = side.objects.map(({ id: _oldId, ...rest }) => ({
      ...rest,
      designSideId: newSide.id,
    }));
    const { error: objectsError } = await supabase.from("DesignObject").insert(objectRows);
    if (objectsError) {
      console.error("[studio] revise copy objects failed:", objectsError);
      return { ok: false, status: 502, error: "Couldn't copy your existing artwork. Please try again." };
    }
  }

  return { ok: true, id: newProject.id };
}
