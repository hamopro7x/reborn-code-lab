import { describe, expect, it } from "vitest";
import { ingestFloor, loadIngestFloors } from "./bybit-ingest-floor.server";

const linked = "2026-12-12T18:00:00.000Z";
const linkedMs = Date.parse(linked);

describe("Bybit ingestion floor", () => {
  it("never records provider history from before the account was linked", () => {
    expect(ingestFloor(Date.UTC(2026, 10, 30), Date.UTC(2026, 11, 11), linked)).toBe(linkedMs);
  });
  it("keeps the later cycle or fresh-start boundary when the account is older", () => {
    expect(ingestFloor(Date.UTC(2026, 11, 31), 0, linked)).toBe(Date.UTC(2026, 11, 31));
    expect(ingestFloor(0, linkedMs + 5, linked)).toBe(linkedMs + 5);
  });
  it("fails closed for a deleted or unknown account", () => {
    expect(ingestFloor(0, 0, undefined)).toBe(Number.POSITIVE_INFINITY);
  });
  it("loads one floor per account and rejects an unreadable boundary", async () => {
    const db = (accountError: unknown) => ({
      from: (table: string) => ({
        select: () => table === "site_settings"
          ? { eq: () => ({ maybeSingle: async () => ({ data: { value: { started_at_ms: 1 } }, error: null }) }) }
          : { in: async () => ({ data: [{ id: "a", created_at: linked }], error: accountError }) },
      }),
    });
    const floors = await loadIngestFloors(db(null), ["a", "a", "gone"], linkedMs + 1000);
    expect(floors.get("a")).toBe(linkedMs);
    expect(floors.get("gone")).toBe(Number.POSITIVE_INFINITY);
    await expect(loadIngestFloors(db({ message: "x" }), ["a"])).rejects.toThrow("bybit_account_floor_read_failed");
  });
});
