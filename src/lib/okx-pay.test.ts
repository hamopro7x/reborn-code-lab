import { describe, expect, it } from "vitest";
import { normalizeOkxPayAddress, okxPayBalanceCalldata, okxPayTokenAmount } from "./okx-pay";

describe("OKX Pay address and ERC-20 decoding", () => {
  it("accepts only a complete EVM address and normalizes its case", () => {
    expect(normalizeOkxPayAddress("0x779DED0C9E1022225F8E0630B35A9B54BE713736")).toBe("0x779ded0c9e1022225f8e0630b35a9b54be713736");
    expect(normalizeOkxPayAddress("0x1234")).toBeNull();
    expect(normalizeOkxPayAddress("not-an-address")).toBeNull();
  });

  it("encodes the exact address in balanceOf calldata", () => {
    expect(okxPayBalanceCalldata("0x0000000000000000000000000000000000000001")).toBe(
      "0x70a082310000000000000000000000000000000000000000000000000000000000000001",
    );
  });

  it("decodes the reported 17.23 USDT without floating-point integer truncation", () => {
    expect(okxPayTokenAmount("0x106e8b0", "0x6")).toBe(17.23);
  });

  it("decodes an 18-decimal asset and rejects malformed replies", () => {
    expect(okxPayTokenAmount("0x8ac7230489e80000", "0x12")).toBe(10);
    expect(okxPayTokenAmount("0x", "0x6")).toBeNull();
    expect(okxPayTokenAmount("0x01", "0x25")).toBeNull();
  });
});
