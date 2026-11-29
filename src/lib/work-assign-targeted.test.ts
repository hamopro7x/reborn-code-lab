import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { autoAssignLedger } from "./work-assign.server";

function fixture() {
  const assignments = new Set<string>();
  const requests: URL[] = [];
  const state = { fail: false };
  const ledger = [
    { id: "new-a", account_id: "a", ref_id: "same-id", kind: "card", occurred_at: "2026-11-29T00:00:01Z", detail: { side: "1", confirmationState: "confirmed" } },
    { id: "other-b", account_id: "b", ref_id: "same-id", kind: "card", occurred_at: "2026-11-29T00:00:01Z", detail: { side: "1", confirmationState: "confirmed" } },
    { id: "held", account_id: "a", ref_id: "waiting", kind: "card", occurred_at: "2026-11-29T00:00:01Z", detail: { side: "1", confirmationState: "waiting" } },
    { id: "reversal-event", account_id: "a", ref_id: "event", kind: "card", occurred_at: "2026-11-29T00:00:01Z", detail: { side: "2", confirmationState: "confirmed" } },
  ];
  const db = createClient("http://fixture.supabase.co", "fixture-key", { auth: { persistSession: false }, global: {
    fetch: async (input, init) => {
      const url = new URL(String(input)); requests.push(url);
      const table = url.pathname.split("/").at(-1);
      if (table === "work_shifts") return Response.json([{ id: "shift", user_id: "employee", started_at: "2026-11-29T00:00:00Z" }]);
      if (table === "bybit_ledger") {
        const account = url.searchParams.get("account_id")?.replace("eq.", "");
        const refs = url.searchParams.get("ref_id")?.slice(4, -1).split(",") ?? [];
        return Response.json(ledger.filter((r) => r.account_id === account && refs.includes(r.ref_id)));
      }
      if (table === "work_txn_assignments") {
        if (state.fail) return Response.json({ message: "DB unavailable" }, { status: 503 });
        expect(url.searchParams.get("on_conflict")).toBe("ledger_id");
        expect(new Headers(init?.headers).get("Prefer")).toContain("resolution=ignore-duplicates");
        const rows = JSON.parse(String(init?.body)) as Array<{ ledger_id: string }>;
        rows.forEach((r) => assignments.add(r.ledger_id));
        return new Response(null, { status: 201 });
      }
      return Response.json([]);
    },
  } });
  return { db, requests, assignments, state };
}

describe("fast targeted shift assignment", () => {
  it("links only the touched account identity and never creates duplicate rows on replay", async () => {
    const { db, requests, assignments } = fixture();
    const touched = [{ account_id: "a", kind: "card", ref_id: "same-id" }];
    await autoAssignLedger(db, touched);
    await autoAssignLedger(db, touched);
    expect([...assignments]).toEqual(["new-a"]);
    const reads = requests.filter((url) => url.pathname.endsWith("bybit_ledger"));
    expect(reads.every((url) => url.searchParams.get("account_id") === "eq.a")).toBe(true);
    expect(reads.every((url) => url.searchParams.get("ref_id") === "in.(same-id)")).toBe(true);
    expect(reads.every((url) => !url.searchParams.has("limit"))).toBe(true);
  });
  it("keeps waiting purchases and side-2 evidence out of assignments", async () => {
    const { db, assignments } = fixture();
    await autoAssignLedger(db, ["waiting", "event"].map((ref_id) => ({ account_id: "a", kind: "card", ref_id })));
    expect(assignments.size).toBe(0);
  });
  it("surfaces an assignment failure so a later recent cycle can retry unchanged ledger rows", async () => {
    const { db, assignments, state } = fixture();
    const touched = [{ account_id: "a", kind: "card", ref_id: "same-id" }];
    state.fail = true;
    await expect(autoAssignLedger(db, touched)).rejects.toThrow("assignment_save_failed");
    state.fail = false;
    await autoAssignLedger(db, touched);
    expect([...assignments]).toEqual(["new-a"]);
  });
});