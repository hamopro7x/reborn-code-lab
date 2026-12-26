import { describe, it, expect } from "vitest";
import { canLinkTikTokOrder, ownsTikTokOrder } from "./order-rules";

describe("customer TikTok recharge rules", () => {
  it("allows sign-in immediately after proof, before admin review", () => {
    expect(canLinkTikTokOrder({ status: "awaiting_confirmation", payment_screenshot: "ORD-12345678/proof.png" }, true)).toBe(true);
  });
  it("never treats a pending order or missing proof as paid", () => {
    expect(canLinkTikTokOrder({ status: "pending_payment", payment_screenshot: "proof" }, true)).toBe(false);
    expect(canLinkTikTokOrder({ status: "awaiting_confirmation" }, true)).toBe(false);
  });
  it("keeps linking available during fulfillment, not after completion or rejection", () => {
    expect(canLinkTikTokOrder({ status: "confirmed", payment_screenshot: "proof" }, true)).toBe(true);
    for (const status of ["completed", "cancelled", "rejected"]) expect(canLinkTikTokOrder({ status, payment_screenshot: "proof" }, true)).toBe(false);
  });
  it("does not require TikTok for unrelated products", () => {
    expect(canLinkTikTokOrder({ status: "awaiting_confirmation", payment_screenshot: "proof" }, false)).toBe(false);
  });
  it("requires the exact order issued to this browser, not another customer or a device id", () => {
    expect(ownsTikTokOrder("ORD-12345678.ORD-ABCDEF12", "ORD-12345678")).toBe(true);
    expect(ownsTikTokOrder("ORD-12345678", "ORD-ABCDEF12")).toBe(false);
    expect(ownsTikTokOrder("device-fingerprint", "ORD-12345678")).toBe(false);
    expect(ownsTikTokOrder(null, "ORD-12345678")).toBe(false);
  });
});