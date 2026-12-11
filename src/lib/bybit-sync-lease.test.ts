import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withBybitLease } from "./bybit-sync-lease.server";

// Atomic update simulator: predicates are evaluated at execution, like PostgreSQL UPDATE.
function database() {
  const rows = new Map<string, any>([["ledger", { id: "ledger", paused: false, lease_until: null }]]);
  const state = { failAcquire: false, failRenew: false };
  const db = { from: () => {
    let patch: any;
    const filters: Record<string, any> = {};
    let expired: number | undefined;
    const execute = () => {
      const row = rows.get(filters["id"]);
      if (state.failAcquire && patch?.lease_until && expired !== undefined) return { data: null, error: { message: "offline" } };
      if (state.failRenew && patch?.lease_until && filters["lease_until"]) return { data: null, error: { message: "offline" } };
      if (!row || Object.entries(filters).some(([key, value]) => row[key] !== value) ||
        (expired !== undefined && row.lease_until && Date.parse(row.lease_until) >= expired)) return { data: null, error: null };
      if (patch) Object.assign(row, patch);
      return { data: { ...row }, error: null };
    };
    const q: any = {
      select: () => q,
      update: (value: any) => { patch = value; return q; },
      upsert: async (value: any) => { if (!rows.has(value.id)) rows.set(value.id, { ...value, paused: false, lease_until: null }); return { error: null }; },
      eq: (key: string, value: any) => { filters[key] = value; return q; },
      or: (value: string) => { expired = Date.parse(value.split("lease_until.lt.")[1] ?? ""); return q; },
      maybeSingle: async () => execute(),
      then: (resolve: (value: any) => void) => Promise.resolve(execute()).then(resolve),
    };
    return q;
  } };
  return { db, rows, state };
}

describe("Bybit database single-flight and finally release", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-29T00:00:00Z")); });
  afterEach(() => vi.useRealTimers());
  it("admits only one instance, renews beyond sixty seconds and releases immediately", async () => {
    const { db, rows } = database();
    let finish: (() => void) | undefined;
    const task = vi.fn(async () => { await new Promise<void>((resolve) => { finish = resolve; }); return { saved: 1, accounts: 2 }; });
    const first = withBybitLease(db, "ledger", task);
    await vi.waitFor(() => expect(task).toHaveBeenCalledTimes(1));
    expect(await withBybitLease(db, "ledger", task)).toMatchObject({ skipped: true });
    await vi.advanceTimersByTimeAsync(61000);
    expect(await withBybitLease(db, "ledger", task)).toMatchObject({ skipped: true });
    finish?.();
    await first;
    expect(rows.get("ledger").lease_until).toBeNull();
    expect(rows.get("ledger").last_result).toMatchObject({ ok: true, saved: 1, accounts: 2 });
    expect(await withBybitLease(db, "ledger", async () => 2)).toEqual({ skipped: false, value: 2 });
  });
  it("releases and records failure even when the callback/import throws", async () => {
    const { db, rows } = database();
    await expect(withBybitLease(db, "ledger", async () => { throw new Error("provider private body"); })).rejects.toThrow();
    expect(rows.get("ledger").lease_until).toBeNull();
    expect(rows.get("ledger").last_result.ok).toBe(false);
    expect(JSON.stringify(rows.get("ledger").last_result)).not.toContain("private");
    expect(rows.get("ledger").last_run_at).toBe("2026-11-29T00:00:00.000Z");
    expect(await withBybitLease(db, "ledger", async () => 1)).toMatchObject({ skipped: false });
  });
  it("fails closed on a DB acquisition failure and retries successfully", async () => {
    const { db, state } = database();
    const task = vi.fn(async () => 1);
    state.failAcquire = true;
    await expect(withBybitLease(db, "ledger", task)).rejects.toThrow("sync_lock_failed");
    expect(task).not.toHaveBeenCalled();
    state.failAcquire = false;
    expect(await withBybitLease(db, "ledger", task)).toMatchObject({ skipped: false });
  });
  it("stops further writes if renewal fails and never releases another owner", async () => {
    const { db, rows, state } = database();
    let finish: (() => void) | undefined;
    const writes = vi.fn();
    const first = withBybitLease(db, "ledger", async (guard) => {
      await new Promise<void>((resolve) => { finish = resolve; }); guard(); writes();
    });
    const caught = first.catch((e: unknown) => e);
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
    state.failRenew = true;
    await vi.advanceTimersByTimeAsync(15000);
    rows.get("ledger").lease_until = "2026-11-29T01:00:00.000Z";
    finish?.();
    expect(await caught).toBeInstanceOf(Error);
    expect(writes).not.toHaveBeenCalled();
    expect(rows.get("ledger").lease_until).toBe("2026-11-29T01:00:00.000Z");
  });
  it("a paused card pipeline does not pause an independent asset pipeline", async () => {
    const { db, rows } = database();
    rows.get("ledger").paused = true;
    const task = vi.fn(async () => 1);
    expect(await withBybitLease(db, "assets", task)).toEqual({ skipped: false, value: 1 });
    expect(rows.get("assets").paused).toBe(false);
    expect(task).toHaveBeenCalledOnce();
  });
  it("an independently paused pipeline remains paused without affecting the card pipeline", async () => {
    const { db, rows } = database();
    rows.set("assets", { id: "assets", paused: true, lease_until: null });
    const assetTask = vi.fn(async () => 1);
    expect(await withBybitLease(db, "assets", assetTask)).toMatchObject({ skipped: true });
    expect(assetTask).not.toHaveBeenCalled();
    expect(await withBybitLease(db, "ledger", async () => 2)).toEqual({ skipped: false, value: 2 });
  });
  it("history owns a separate lease and cannot delay the card lease", async () => {
    const { db } = database();
    let finish: (() => void) | undefined;
    const history = withBybitLease(db, "card-followup", async () => new Promise<void>((resolve) => { finish = resolve; }));
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
    expect(await withBybitLease(db, "ledger", async () => 1)).toEqual({ skipped: false, value: 1 });
    finish?.();
    await history;
  });
});