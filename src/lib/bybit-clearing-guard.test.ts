import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isLatePurchasePosting } from "./bybit-settlement";

// The database guard must decide exactly like the application rule.
const posted = Date.parse("2026-12-13T14:36:00Z");
const lifecycle = (startedMs: number) => String((BigInt(startedMs) - 1288834974657n) << 22n);
const cases = [
  { id: "real", side: "1", started: posted - 2_000, raw: "string", kept: true },
  { id: "copy", side: "1", started: posted - 11 * 3_600_000, raw: "string", kept: false },
  { id: "copy-object", side: "1", started: posted - 11 * 60_000, raw: "object", kept: false },
  { id: "copy-no-side", side: "", started: posted - 3_600_000, raw: "string", kept: false },
  { id: "late-reversal", side: "2", started: posted - 3_600_000, raw: "string", kept: true },
  { id: "late-refund", side: "4", started: posted - 3_600_000, raw: "string", kept: true },
  { id: "no-lifecycle", side: "1", started: null, raw: "string", kept: true },
] as const;

describe("database guard against Bybit clearing copies", () => {
  let db: PGlite;
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated;
      CREATE TABLE bybit_card_txns(account_id uuid, txn_id text, amount numeric, txn_time bigint, txn_type text, detail jsonb NOT NULL DEFAULT '{}');`);
    await db.exec(readFileSync(new URL("../../supabase/manual/bybit_block_clearing_copy.sql", import.meta.url), "utf8"));
  });
  afterAll(async () => { await db.close(); });
  it("stores real purchases, reversals and refunds and silently drops late purchase copies", async () => {
    for (const c of cases) {
      const provider = { side: c.side, txnCreate: posted, ...(c.started ? { consumeIdLifecycle: lifecycle(c.started) } : {}) };
      expect(!isLatePurchasePosting(provider)).toBe(c.kept);
      const detail = { side: c.side, raw: c.raw === "string" ? JSON.stringify(provider) : provider };
      await db.query("insert into bybit_card_txns values ('00000000-0000-0000-0000-000000000001',$1,5,$2,$3,$4::jsonb)",
        [c.id, posted, c.side || null, JSON.stringify(detail)]);
    }
    const stored = await db.query<{ txn_id: string }>("select txn_id from bybit_card_txns order by txn_id");
    expect(stored.rows.map((r) => r.txn_id)).toEqual(cases.filter((c) => c.kept).map((c) => c.id).sort());
  });
});
