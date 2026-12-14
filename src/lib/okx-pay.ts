/** Public OKX Pay / X Layer configuration and pure ERC-20 helpers. */
export const XLAYER_CHAIN_ID = "0xc4";

/** Official X Layer payment assets published by OKX. */
export const OKX_PAY_TOKENS = [
  { coin: "USDT", contract: "0x779ded0c9e1022225f8e0630b35a9b54be713736" },
  { coin: "USDC", contract: "0xb6ceceab302e2e4948951ee7843fc24e92933061" },
  { coin: "USDG", contract: "0x4ae46a509f6b1d9056937ba4500cb143933d2dc8" },
] as const;

export type OkxPayCoin = { coin: string; amount: number; usd: number };
export type OkxPayBalance = {
  address: string | null;
  coins: OkxPayCoin[];
  totalUsd: number;
  failed: string | null;
};

export function normalizeOkxPayAddress(value: unknown): string | null {
  const address = String(value ?? "").trim().toLowerCase();
  return /^0x[0-9a-f]{40}$/.test(address) ? address : null;
}

/** ERC-20 balanceOf(address), ABI-encoded without an external dependency. */
export function okxPayBalanceCalldata(address: string): string {
  const normalized = normalizeOkxPayAddress(address);
  if (!normalized) throw new Error("عنوان OKX Pay غير صالح");
  return `0x70a08231${normalized.slice(2).padStart(64, "0")}`;
}

export function okxPayTokenAmount(rawBalance: unknown, rawDecimals: unknown): number | null {
  if (typeof rawBalance !== "string" || typeof rawDecimals !== "string") return null;
  if (!/^0x[0-9a-f]+$/i.test(rawBalance) || !/^0x[0-9a-f]+$/i.test(rawDecimals)) return null;
  try {
    const raw = BigInt(rawBalance);
    const decimals = Number(BigInt(rawDecimals));
    if (raw < 0n || !Number.isInteger(decimals) || decimals < 0 || decimals > 36) return null;
    const divisor = 10n ** BigInt(decimals);
    const whole = raw / divisor;
    const fraction = raw % divisor;
    const amount = Number(whole) + Number(fraction) / Number(divisor);
    return Number.isFinite(amount) ? amount : null;
  } catch {
    return null;
  }
}
