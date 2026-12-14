import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  cards: new Map<string, any>(), ledger: new Map<string, any>(), assignments: new Map<string, any>(), okxSync: vi.fn(async () => 0),
  lease: null as string | null, result: {} as any, failIngest: false, failAssignment: false,
  providerFailure: false, failKeys: false, providerCalls: 0, ledgerWrites: 0, requests: [] as URL[], linkedAt: "2026-11-28T20:00:00Z", cursor: null as any, rateLimited: false,
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: createClient("https://fast-fixture.supabase.co", "fixture-key", { auth: { persistSession: false }, global: {
    fetch: async (input, init) => {
      const url = new URL(String(input)); state.requests.push(url);
      const table = url.pathname.split("/").at(-1);
      const body = JSON.parse(String(init?.body ?? "null"));
      const object = new Headers(init?.headers).get("Accept")?.includes("object");
      const response = (rows: any[]) => new Response(JSON.stringify(object ? rows[0] ?? null : rows), {
        headers: { "content-type": "application/json", "content-range": `0-${Math.max(0, rows.length - 1)}/${rows.length}` },
      });
      if (table === "bybit_sync_state") {
        // Auxiliary work is deliberately paused in this isolated card-path fixture.
        if (url.searchParams.get("id") !== "eq.ledger") return response([]);
        if (init?.method === "PATCH") {
          const expected = url.searchParams.get("lease_until")?.slice(3);
          if (expected && state.lease !== expected || url.searchParams.has("or") && state.lease && Date.parse(state.lease) >= Date.now()) return response([]);
          state.lease = body.lease_until;
          if (body.last_result) state.result = body.last_result;
        }
        return response([{ id: "ledger", paused: false }]);
      }
      if (table === "bybit_accounts") return response(url.searchParams.has("frozen") || url.searchParams.get("provider") === "eq.okx" ? [] : [{ id: "a", name: "Fixture", sort_order: 1, created_at: state.linkedAt }]);
      if (table === "bybit_account_get_keys") return state.failKeys
        ? Response.json({ message: "DB unavailable" }, { status: 503 })
        : response([{ api_key: "fixture-provider", api_secret: "fixture-secret" }]);
      if (table === "bybit_ingest_confirmed") {
        if (state.failIngest) return Response.json({ message: "DB timeout" }, { status: 503 });
        for (const row of body.p_rows) {
          const key = `${body.p_account}:${row.txn_id}`;
          const old = state.cards.get(key);
          const created_at = old?.created_at ?? new Date().toISOString();
          const confirmed_at = Date.parse(row.observed_at) - Date.parse(created_at) >= 30000 ? row.observed_at : null;
          state.cards.set(key, { ...row, created_at, confirmed_at, detail: { ...row.detail, confirmationState: confirmed_at ? "confirmed" : "waiting" } });
        }
        return Response.json(null);
      }
      if (table === "site_settings") {
        if (init?.method === "POST") state.cursor = (Array.isArray(body) ? body[0] : body).value;
        return response(state.cursor ? [{ value: state.cursor }] : []);
      }
      if (table === "work_shifts") return response([{ id: "shift", user_id: "employee", started_at: "2026-11-28T20:00:00Z" }]);
      const accountFilter = url.searchParams.get("account_id");
      const accountIds = accountFilter?.startsWith("eq.")
        ? [accountFilter.slice(3)]
        : accountFilter?.startsWith("in.(")
          ? accountFilter.slice(4, -1).split(",").filter(Boolean)
          : null;
      const inScope = (row: any) => !accountIds || accountIds.includes(String(row.account_id));
      if (table === "bybit_card_txns") {
        return response([...state.cards.values()].filter(inScope).map((r) => ({ ...r,
          tradeStatus: r.detail.tradeStatus, side: r.detail.side, confirmationState: r.detail.confirmationState, lifecycle: r.detail.consumeIdLifecycle ?? null,
        })));
      }
      if (table === "bybit_ledger") {
        if (init?.method === "POST") {
          state.ledgerWrites++;
          for (const row of body) state.ledger.set(`${row.account_id}:${row.kind}:${row.ref_id}`, { ...row, id: `ledger-${row.account_id}-${row.ref_id}` });
        }
        return response([...state.ledger.values()].filter(inScope).map((r) => ({ ...r,
          tradeStatus: r.detail.tradeStatus, side: r.detail.side, linkedReversal: r.detail.linkedReversal ?? null,
        })));
      }
      if (table === "work_txn_assignments") {
        if (init?.method === "POST") {
          if (state.failAssignment) return Response.json({ message: "DB timeout" }, { status: 503 });
          for (const row of body) if (!state.assignments.has(row.ledger_id)) state.assignments.set(row.ledger_id, row);
        }
        return response([...state.assignments.values()].map((r) => ({ ...r, bybit_ledger: [...state.ledger.values()].find((l) => l.id === r.ledger_id) })));
      }
      return response([]);
    },
  } }),
}));

vi.mock("./okx.server", () => ({ syncAllOkx: state.okxSync }));

import { syncAllRecent, fetchLedgerPage, fetchCardTxnsPage, fetchP2P, resumeCardFollowup } from "./bybit.server";
import { workTable } from "./work.server";

describe("recent provider-to-database-to-three-views integration (isolated fixture)", () => {
  beforeEach(() => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-29T00:00:00Z"));
    state.cards.clear(); state.ledger.clear(); state.assignments.clear(); state.requests.length = 0;
    state.cursor = null; state.rateLimited = false; state.lease = null; state.linkedAt = "2026-11-28T20:00:00Z"; state.failIngest = false; state.failAssignment = false;
    state.providerFailure = false; state.failKeys = false; state.providerCalls = 0; state.ledgerWrites = 0;
    state.okxSync.mockClear();
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      // Refuse anything except the fake provider path; never contact production.
      if (url.origin !== "https://api.bybit.com" || !url.pathname.endsWith("query-asset-records")) throw new Error("unexpected external request in test");
      expect(new Headers(init?.headers).get("X-BAPI-API-KEY")).toBe("fixture-provider");
      state.providerCalls++;
      if (state.providerFailure) throw new Error("provider timeout");
      if (state.rateLimited) return Response.json({ retCode: 10006, retMsg: "Too many visits!" });
      return Response.json({ retCode: 0, result: { data: [{ txnId: "new", txnCreate: Date.parse("2026-11-28T23:59:00Z"), side: "1", tradeStatus: "0", basicAmount: "12", basicCurrency: "USD", merchName: "TikTok", pan4: "1234" }] } });
    });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  it("never records provider history from before the account was linked", async () => {
    state.linkedAt = "2026-11-28T23:59:30Z"; // provider row is 23:59:00, i.e. older than the link
    await syncAllRecent(); await vi.advanceTimersByTimeAsync(30000); await syncAllRecent();
    expect(state.providerCalls).toBeGreaterThan(0);
    expect(state.cards.size).toBe(0); expect(state.ledger.size).toBe(0); expect(state.assignments.size).toBe(0);
  });
  it("hides live provider orders from before the account was linked", async () => {
    state.linkedAt = "2026-11-28T23:00:00Z";
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      if (!String(input).startsWith("https://api.bybit.com/v5/p2p/order/simplifyList")) throw new Error("unexpected external request in test");
      return Response.json({ retCode: 0, ret_code: 0, result: { items: [
        { id: "old", side: 1, amount: "5", createDate: String(Date.parse("2026-11-28T22:59:00Z")) },
        { id: "new", side: 1, amount: "5", createDate: String(Date.parse("2026-11-28T23:30:00Z")) },
      ] } });
    });
    expect((await fetchP2P("a")).map((row) => row.id)).toEqual(["new"]);
  });
  it("archives on the first cycle, confirms at 30s, and all views read it in that eligible cycle", async () => {
    await syncAllRecent();
    expect(state.cards.size).toBe(1);
    expect(state.ledger.size).toBe(0);
    await vi.advanceTimersByTimeAsync(30000);
    await syncAllRecent();
    expect(state.ledger.size).toBe(1);
    expect(state.assignments.size).toBe(1);
    const central = await fetchLedgerPage({ accountId: "a" });
    const employee = await workTable({ userId: "employee", shiftId: "shift" });
    const account = await fetchCardTxnsPage({ accountId: "a" });
    expect(central.rows[0]).toMatchObject({ refId: "new", amount: -12 });
    expect(employee.rows[0]).toMatchObject({ ledgerId: "ledger-a-new", amount: -12 });
    expect(account.rows[0]).toMatchObject({ id: "new", amount: 12 });
    expect(state.providerCalls).toBe(10); // one page x five types x two cycles; reads add no API calls
    await syncAllRecent();
    expect(state.cards.size).toBe(1); expect(state.ledger.size).toBe(1); expect(state.assignments.size).toBe(1);
    expect(state.ledgerWrites).toBe(1);
  });
  it("continues after provider/DB failure and always frees the card lease", async () => {
    state.providerFailure = true;
    await expect(syncAllRecent()).rejects.toThrow("recent_account_sync_failed");
    expect(state.lease).toBeNull();
    state.providerFailure = false; state.failIngest = true;
    await expect(syncAllRecent()).rejects.toThrow("recent_account_sync_failed");
    expect(state.lease).toBeNull();
    state.failIngest = false;
    await syncAllRecent();
    expect(state.cards.size).toBe(1);
    expect(state.result.ok).toBe(true);
  });
  it("starts OKX independently even when Bybit provider or credential reads fail", async () => {
    state.providerFailure = true;
    await expect(syncAllRecent()).rejects.toThrow("recent_account_sync_failed");
    expect(state.okxSync).toHaveBeenCalledWith(false);
    state.okxSync.mockClear();
    state.providerFailure = false; state.failKeys = true;
    await expect(syncAllRecent()).rejects.toThrow("recent_account_sync_failed");
    expect(state.okxSync).toHaveBeenCalledWith(false);
  });
  it("retries a missed assignment even when the ledger row did not change", async () => {
    await syncAllRecent(); await vi.advanceTimersByTimeAsync(30000);
    state.failAssignment = true;
    await expect(syncAllRecent()).rejects.toThrow("recent_account_sync_failed");
    expect(state.ledger.size).toBe(1); expect(state.assignments.size).toBe(0);
    state.failAssignment = false;
    await syncAllRecent();
    expect(state.assignments.size).toBe(1); expect(state.ledgerWrites).toBe(1);
  });
  it("the account list never shows an archived clearing copy of an earlier purchase", async () => {
    await syncAllRecent(); await vi.advanceTimersByTimeAsync(30000); await syncAllRecent();
    const original = state.cards.get("a:new");
    const started = Number(original.txn_time) - 20 * 60_000;
    const lifecycle = String((BigInt(started) - 1288834974657n) << 22n);
    state.cards.set("a:copy", { ...original, txn_id: "copy", txn_time: Number(original.txn_time) + 1000,
      detail: { ...original.detail, txnId: "copy", consumeIdLifecycle: lifecycle } });
    const page = await fetchCardTxnsPage({ accountId: "a" });
    expect(page.total).toBe(1);
    expect(page.rows.map((row) => row.id)).toEqual(["new"]);
  });
  it("a rate-limited account waits for the next cycle without failing the sync or losing its history position", async () => {
    await resumeCardFollowup();
    const cursor = { ...state.cursor };
    state.rateLimited = true;
    await expect(syncAllRecent()).resolves.toMatchObject({ limited: 1 });
    expect(state.result).toMatchObject({ ok: true, limited: 1 });
    await vi.advanceTimersByTimeAsync(3000);
    await resumeCardFollowup();
    expect(state.cursor).toEqual(cursor);
    state.rateLimited = false;
    await vi.advanceTimersByTimeAsync(3000);
    await expect(syncAllRecent()).resolves.toMatchObject({ limited: 0 });
    expect(state.cards.size).toBe(1);
  });
  it("sends one card request at a time per account", async () => {
    let open = 0; let peak = 0;
    vi.stubGlobal("fetch", async () => {
      open++; peak = Math.max(peak, open);
      await new Promise((resolve) => setTimeout(resolve, 10));
      open--;
      return Response.json({ retCode: 0, result: { data: [] } });
    });
    const run = syncAllRecent(); await vi.advanceTimersByTimeAsync(200); await run;
    expect(peak).toBe(1);
  });
  it("does not confuse a timed-out credential read with an unconfigured account", async () => {
    state.failKeys = true;
    await expect(syncAllRecent()).rejects.toThrow("recent_account_sync_failed");
    expect(state.providerCalls).toBe(0);
    expect(state.result.ok).toBe(false);
    expect(state.lease).toBeNull();
    state.failKeys = false;
    await syncAllRecent();
    expect(state.cards.size).toBe(1);
  });
});