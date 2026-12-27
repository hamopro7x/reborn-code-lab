/** Recover a stale checkout without replacing a proof already reviewed by staff. */
export async function submitCheckoutProof(
  readOrder: () => Promise<{ status: string } | null>,
  upload: () => Promise<void>,
): Promise<"submitted" | "existing_order"> {
  const order = await readOrder();
  if (!order) throw new Error("الطلب غير موجود؛ ارجع للمتجر وراجع طلباتك.");
  if (order.status !== "pending_payment") return "existing_order";
  try {
    await upload();
    return "submitted";
  } catch (error) {
    // A prior attempt or staff action can finish while this tab is uploading.
    const latest = await readOrder().catch(() => null);
    if (latest && latest.status !== "pending_payment") return "existing_order";
    throw error;
  }
}