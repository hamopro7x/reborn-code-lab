import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./bybit-ingest-floor.server", () => ({
  loadIngestFloors: async () => new Map([["account-a", Date.parse("2026-11-11T01:00:00Z")]]),
}));

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  from: (table: string) => {
    if (table === "site_settings") return {
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
    };
    return {
      select: (columns: string) => columns === "provider" ? {
        eq: () => ({ maybeSingle: async () => ({ data: { provider: "okx" }, error: null }) }),
      } : {
        in: async () => ({ data: [{ id: "account-a", created_at: "2026-11-11T01:00:00Z" }], error: null }),
      },
    };
  },
  rpc: async () => ({ data: [{ api_key: "test-key", api_secret: JSON.stringify({ okx: 1, secret: "test-secret", passphrase: "test-pass" }) }] }),
} }));

import { fetchOkxMovements } from "./okx.server";

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("OKX movement ingestion boundary", () => {
  it("returns only movements at or after the account link time", async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-11T01:23:00Z"));
    const request = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      const internal = url.searchParams.get("type") === "3";
      const deposit = url.pathname.endsWith("deposit-history");
      const data = internal && deposit ? [
        { depId: "before-link", ccy: "USDT", amt: "8", state: "2", ts: String(Date.parse("2026-11-11T00:59:00Z")) },
        { depId: "after-link", ccy: "USDT", amt: "12", state: "2", ts: String(Date.parse("2026-11-11T01:01:00Z")) },
      ] : [];
      return Response.json({ code: "0", data });
    });
    vi.stubGlobal("fetch", request);
    const result = await fetchOkxMovements("account-a");
    expect(result.internal.deposits.map((row) => row.id)).toEqual(["after-link"]);
    expect(result.internal.withdrawals).toEqual([]);
    expect(result.onchain).toEqual({ deposits: [], withdrawals: [] });
    expect(request).toHaveBeenCalledTimes(4);
  });
});
