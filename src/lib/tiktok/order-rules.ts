import { parseOrderCookie } from "../order-cookie";

export function ownsTikTokOrder(cookie: string | undefined | null, code: string) {
  return parseOrderCookie(cookie).includes(code);
}
export function canLinkTikTokOrder(order: { status: string; payment_screenshot?: string | null }, isRecharge: boolean) {
  return isRecharge && !!order.payment_screenshot && ["awaiting_confirmation", "confirmed"].includes(order.status);
}

// A recharge may only start once the payment behind the order has been verified
// by staff; an uploaded receipt alone is not a verified payment.
export function isTikTokPaymentVerified(order: { status: string }) {
  return ["confirmed", "completed"].includes(order.status);
}
