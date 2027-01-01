import { describe, expect, it } from "vitest";
import { tikTokOrderProgress } from "./order-progress";

describe("customer TikTok progress", () => {
  it("does not treat a new order as a received or reviewed payment", () => {
    expect(tikTokOrderProgress("pending_payment")).toEqual({ stopped: false, receiptReceived: false, paymentReviewed: false, staffCompleted: false });
  });
  it("receipt upload is not employee approval or fulfillment", () => {
    expect(tikTokOrderProgress("awaiting_confirmation")).toEqual({ stopped: false, receiptReceived: true, paymentReviewed: false, staffCompleted: false });
  });
  it("reviewed payment does not claim completed fulfillment", () => {
    expect(tikTokOrderProgress("confirmed")).toEqual({ stopped: false, receiptReceived: true, paymentReviewed: true, staffCompleted: false });
  });
  it("recognizes staff completion separately", () => {
    expect(tikTokOrderProgress("completed").staffCompleted).toBe(true);
  });
  it.each(["rejected", "cancelled"])("stops progression for %s", (status) => {
    expect(tikTokOrderProgress(status)).toEqual({ stopped: true, receiptReceived: false, paymentReviewed: false, staffCompleted: false });
  });
  it("unknown status never implies successful payment", () => {
    expect(tikTokOrderProgress("provider_unknown").paymentReviewed).toBe(false);
    expect(tikTokOrderProgress("provider_unknown").staffCompleted).toBe(false);
  });
});