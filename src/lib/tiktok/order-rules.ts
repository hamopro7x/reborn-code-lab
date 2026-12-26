import { parseOrderCookie } from "../order-cookie";

export function ownsTikTokOrder(cookie: string | undefined | null, code: string) {
  return parseOrderCookie(cookie).includes(code);
}
export function canLinkTikTokOrder(order: { status: string; payment_screenshot?: string | null }, isRecharge: boolean) {
  return isRecharge && !!order.payment_screenshot && ["awaiting_confirmation", "confirmed"].includes(order.status);
}
