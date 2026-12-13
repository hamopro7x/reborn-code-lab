import { describe, expect, it } from "vitest";
import { isLatePurchasePosting, lifecycleStartMs, storedLatePurchasePosting } from "./bybit-settlement";
import { isLateSettlementRecord } from "./bybit.server";

// Real provider shapes: the same 51.5 USD purchase (03:01) and the copy Bybit posted at 16:36.
const original = { side: "1", txnId: "3000000766268286", txnCreate: "1797123695000", consumeIdLifecycle: "2131917412191252480", basicAmount: "51.5" };
const copy = { ...original, txnId: "3000000767100501", txnCreate: "1797172619000" };

describe("re-posted copies of earlier Bybit purchases", () => {
  it("reads the real purchase moment from the lifecycle id", () => {
    expect(Math.abs((lifecycleStartMs(original.consumeIdLifecycle) ?? 0) - 1797123695000)).toBeLessThan(5_000);
    expect(lifecycleStartMs("abc")).toBeNull();
    expect(lifecycleStartMs(undefined)).toBeNull();
  });

  it("keeps the purchase recorded when it happened and drops the later copy", () => {
    expect(isLatePurchasePosting(original)).toBe(false);
    expect(isLatePurchasePosting(copy)).toBe(true);
    expect(isLateSettlementRecord(original)).toBe(false);
    expect(isLateSettlementRecord(copy)).toBe(true);
  });

  it("never drops a late reversal or refund of that purchase", () => {
    expect(isLatePurchasePosting({ ...copy, side: "2" })).toBe(false);
    expect(isLatePurchasePosting({ ...copy, side: "5" })).toBe(false);
  });

  it("keeps records without a readable lifecycle id", () => {
    expect(isLatePurchasePosting({ side: "1", txnCreate: "1797172619000" })).toBe(false);
    expect(isLatePurchasePosting({ side: "1", txnCreate: "1797172619000", consumeIdLifecycle: "12" })).toBe(false);
  });

  it("applies the same rule to archived rows", () => {
    expect(storedLatePurchasePosting({ detail: { raw: JSON.stringify(copy) } })).toBe(true);
    expect(storedLatePurchasePosting({ detail: { raw: JSON.stringify(original) } })).toBe(false);
    expect(storedLatePurchasePosting({ detail: { raw: "not json" } })).toBe(false);
    expect(storedLatePurchasePosting({})).toBe(false);
  });
});
