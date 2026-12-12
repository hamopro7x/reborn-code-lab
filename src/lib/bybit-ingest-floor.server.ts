// One ingestion floor for every Bybit write path (card archive + central ledger).
// A linked account never records provider history from before it was linked:
// re-adding a deleted account creates a new row, so its old history stays out.
import { currentCycleStart } from "./monthly-cycle.server";

export function ingestFloor(cycleStart: number, freshStartMs: unknown, accountCreatedAt: unknown): number {
  const fresh = Number(freshStartMs);
  const linked = typeof accountCreatedAt === "string" ? Date.parse(accountCreatedAt) : NaN;
  // Unknown/deleted account: fail closed, nothing is eligible.
  if (!Number.isFinite(linked)) return Number.POSITIVE_INFINITY;
  return Math.max(cycleStart, Number.isFinite(fresh) && fresh > 0 ? fresh : 0, linked);
}

/** Floors (ms, UTC) per account; throws when a boundary cannot be read. */
export async function loadIngestFloors(db: any, accountIds: string[], nowMs: number = Date.now()): Promise<Map<string, number>> {
  const ids = [...new Set(accountIds.filter(Boolean))];
  const floors = new Map<string, number>();
  if (!ids.length) return floors;
  const cycleStart = currentCycleStart(nowMs);
  const { data: setting, error: settingError } = await db
    .from("site_settings").select("value").eq("key", "bybit_fresh_start_v1").maybeSingle();
  if (settingError) throw new Error("bybit_fresh_start_read_failed");
  const { data: accounts, error: accountError } = await db
    .from("bybit_accounts").select("id,created_at").in("id", ids);
  if (accountError) throw new Error("bybit_account_floor_read_failed");
  const created = new Map<string, unknown>((accounts ?? []).map((a: any) => [String(a.id), a.created_at]));
  for (const id of ids) floors.set(id, ingestFloor(cycleStart, (setting?.value as any)?.started_at_ms, created.get(id)));
  return floors;
}
