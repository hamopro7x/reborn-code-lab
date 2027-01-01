/** Presentation only: order completion is a staff status, not a provider receipt. */
export function tikTokOrderProgress(status: string) {
  const stopped = status === "rejected" || status === "cancelled";
  const receiptReceived = ["awaiting_confirmation", "confirmed", "completed"].includes(status);
  const paymentReviewed = status === "confirmed" || status === "completed";
  const staffCompleted = status === "completed";
  return { stopped, receiptReceived, paymentReviewed, staffCompleted };
}