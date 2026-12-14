import { afterEach, describe, expect, it, vi } from "vitest";

let storedPayAddress: string | null = null;
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  from: (table: string) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({
    data: table === "bybit_accounts" ? { provider: "okx" } : { value: storedPayAddress ? { address: storedPayAddress } : null },
  }) }) }) }),
  rpc: async () => ({ data: [{ api_key: "test-key", api_secret: JSON.stringify({ okx: 1, secret: "test-secret", passphrase: "test-pass" }) }] }),
} }));
import { fetchOkxBalances } from "./okx.server";

afterEach(() => {
  vi.unstubAllGlobals();
  storedPayAddress = null;
});
function mockBalances(valuation: unknown[], funding: unknown[] = [], trading: unknown[] = [], failValuation = false) {
  const request = vi.fn(async (url: string) => {
    const path = new URL(url).pathname;
    const data = path === "/api/v5/asset/balances" ? funding : path === "/api/v5/account/balance" ? trading : valuation;
    return new Response(JSON.stringify(path.endsWith("asset-valuation") && failValuation ? { code: "50120", msg: "unavailable" } : { code: "0", data }));
  });
  vi.stubGlobal("fetch", request);
  return request;
}
describe("OKX overview balances", () => {
  it("uses the official 7.65 USD overview, not only USDT or summed components", async () => {
    const request = mockBalances([{ totalBal: "7.65" }], [{ ccy: "USDG", bal: "2" }], [{ totalEq: "3", details: [{ ccy: "USDT", cashBal: "3", eqUsd: "3" }] }]);
    const result = await fetchOkxBalances("account-a");
    expect(result.totalUsd).toBe(7.65);
    expect(result.coins.find(c => c.coin === "USDG")?.total).toBe(2);
    expect(request.mock.calls.some(([url]) => url === "https://www.okx.com/api/v5/asset/asset-valuation?ccy=USD")).toBe(true);
  });
  it("includes USDG funding in the fallback when valuation fails", async () => {
    mockBalances([], [{ ccy: "USDG", bal: "7.65" }], [], true);
    expect((await fetchOkxBalances("account-a")).totalUsd).toBe(7.65);
  });
  it("accepts a real zero overview without substituting older component balances", async () => {
    mockBalances([{ totalBal: "0" }], [{ ccy: "USDT", bal: "7.65" }]);
    expect((await fetchOkxBalances("account-a")).totalUsd).toBe(0);
  });
  it("reports the per-wallet split OKX returned, and null when it returned none", async () => {
    mockBalances([{ totalBal: "690.73", details: { funding: "673.5", trading: "0", pay: "17.23" } }]);
    expect((await fetchOkxBalances("account-a")).overview).toEqual({
      total: 690.73,
      parts: [{ name: "funding", usd: 673.5 }, { name: "pay", usd: 17.23 }],
    });
    mockBalances([], [{ ccy: "USDT", bal: "7.65" }], [], true);
    expect((await fetchOkxBalances("account-a")).overview).toBeNull();
  });
  it("does not treat missing valuation as a zero balance", async () => {
    mockBalances([{}], [{ ccy: "USDT", bal: "7.65" }]);
    expect((await fetchOkxBalances("account-a")).totalUsd).toBe(7.65);
  });
  it("adds the on-chain 17.23 Pay balance to the same account cards and detail response", async () => {
    storedPayAddress = "0x0000000000000000000000000000000000000001";
    const exchange = mockBalances([{ totalBal: "673.5", details: { funding: "673.5" } }], [{ ccy: "USDT", bal: "673.5" }]);
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url !== "https://xlayerrpc.okx.com") return exchange(url);
      const calls = JSON.parse(String(init?.body)) as { id: number; method: string }[];
      return new Response(JSON.stringify(calls.map((call) => ({
        id: call.id,
        result: call.method === "eth_chainId" ? "0xc4" : call.id === 10 ? "0x106e8b0" : call.id % 2 === 0 ? "0x0" : "0x6",
      }))));
    }));
    const result = await fetchOkxBalances("account-a");
    expect(result.totalUsd).toBe(690.73);
    expect(result.pay.totalUsd).toBe(17.23);
    expect(result.coins.find((coin) => coin.coin === "USDT")).toMatchObject({ funding: 673.5, pay: 17.23, total: 690.73 });
  });
  it("keeps exchange balances visible when the public Pay read fails", async () => {
    storedPayAddress = "0x0000000000000000000000000000000000000001";
    const exchange = mockBalances([{ totalBal: "673.5" }], [{ ccy: "USDT", bal: "673.5" }]);
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.includes("xlayer")) throw new Error("offline");
      return exchange(url);
    }));
    const result = await fetchOkxBalances("account-a");
    expect(result.totalUsd).toBe(673.5);
    expect(result.pay.failed).toContain("لا يشمل Pay");
  });
});