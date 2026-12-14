import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchOkxPayBalance } from "./okx-pay.server";

const ADDRESS = "0x0000000000000000000000000000000000000001";
const hex = (value: bigint) => `0x${value.toString(16)}`;

afterEach(() => vi.unstubAllGlobals());

function mockRpc(chainId = "0xc4") {
  const request = vi.fn(async (_url: string, init?: RequestInit) => {
    const calls = JSON.parse(String(init?.body)) as { id: number; method: string }[];
    const replies = calls.map((call) => {
      if (call.method === "eth_chainId") return { id: call.id, result: chainId };
      // Three balance calls, followed by their decimals calls in the same batch.
      const isBalance = (call.id - 10) % 2 === 0;
      if (call.id === 10) return { id: call.id, result: hex(17_230_000n) };
      if (call.id === 12) return { id: call.id, result: hex(2_500_000n) };
      if (isBalance) return { id: call.id, result: "0x0" };
      return { id: call.id, result: "0x6" };
    });
    return new Response(JSON.stringify(replies));
  });
  vi.stubGlobal("fetch", request);
  return request;
}

describe("OKX Pay X Layer balance", () => {
  it("reads USDT and USDC from the same public Pay address in one batch", async () => {
    const request = await mockRpc();
    const result = await fetchOkxPayBalance(ADDRESS);
    expect(result.totalUsd).toBe(19.73);
    expect(result.coins).toEqual([
      { coin: "USDT", amount: 17.23, usd: 17.23 },
      { coin: "USDC", amount: 2.5, usd: 2.5 },
    ]);
    expect(request).toHaveBeenCalledTimes(1);
    expect(String(request.mock.calls[0]?.[0])).toBe("https://xlayerrpc.okx.com");
  });

  it("refuses a reply from the wrong chain instead of showing a false balance", async () => {
    mockRpc("0x1");
    await expect(fetchOkxPayBalance(ADDRESS)).rejects.toThrow("xlayer_wrong_chain");
  });

  it("uses the second official RPC when the first is unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockImplementationOnce(async (_url: string, init?: RequestInit) => {
        const calls = JSON.parse(String(init?.body)) as { id: number; method: string }[];
        return new Response(JSON.stringify(calls.map((call) => ({
          id: call.id,
          result: call.method === "eth_chainId" ? "0xc4" : call.id % 2 === 0 ? "0x0" : "0x6",
        }))));
      }));
    expect((await fetchOkxPayBalance(ADDRESS)).totalUsd).toBe(0);
  });
});

describe("OKX Pay stored address failure", () => {
  it("reports a Pay-only failure instead of throwing when the saved address cannot be read", async () => {
    vi.resetModules();
    vi.doMock("@/integrations/supabase/client.server", () => ({
      supabaseAdmin: {
        from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: "timeout" } }) }) }) }),
      },
    }));
    const { getOkxPayBalance } = await import("./okx-pay.server");
    const result = await getOkxPayBalance("acc-1");
    expect(result.totalUsd).toBe(0);
    expect(result.failed).toBeTruthy();
    vi.doUnmock("@/integrations/supabase/client.server");
  });
});
