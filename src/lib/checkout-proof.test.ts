import { describe, expect, it, vi } from "vitest";
import { submitCheckoutProof } from "./checkout-proof";

describe("checkout proof submission", () => {
  it("uploads a customer's proof while payment is pending", async () => {
    const upload = vi.fn().mockResolvedValue(undefined);
    expect(await submitCheckoutProof(async () => ({ status: "pending_payment" }), upload)).toBe("submitted");
    expect(upload).toHaveBeenCalledOnce();
  });
  it.each(["awaiting_confirmation", "confirmed", "completed", "cancelled"])("does not upload or overwrite a proof for %s", async (status) => {
    const upload = vi.fn();
    expect(await submitCheckoutProof(async () => ({ status }), upload)).toBe("existing_order");
    expect(upload).not.toHaveBeenCalled();
  });
  it("recovers when an earlier submission finishes during upload", async () => {
    const read = vi.fn().mockResolvedValueOnce({ status: "pending_payment" }).mockResolvedValueOnce({ status: "awaiting_confirmation" });
    expect(await submitCheckoutProof(read, async () => { throw new Error("state changed"); })).toBe("existing_order");
  });
  it("keeps genuine upload failures retryable", async () => {
    await expect(submitCheckoutProof(async () => ({ status: "pending_payment" }), async () => { throw new Error("upload failed"); })).rejects.toThrow("upload failed");
  });
  it("never uploads for a missing order or a failed lookup", async () => {
    const upload = vi.fn();
    await expect(submitCheckoutProof(async () => null, upload)).rejects.toThrow("الطلب غير موجود");
    await expect(submitCheckoutProof(async () => { throw new Error("offline"); }, upload)).rejects.toThrow("offline");
    expect(upload).not.toHaveBeenCalled();
  });
});