import { bybitFailureCode } from "./bybit-rate-limit";
import { APP_BUILD_ID } from "./build-id";
// Existing service-role state table only; no financial rows or schema changes.
const LEASE_MS = 90_000; // > the 30s DB deadline, renewed while the task actually runs
const RENEW_MS = 15_000;

export type LeaseGuard = () => void;
export async function withBybitLease<T>(db: any, id: string, run: (guard: LeaseGuard) => Promise<T>): Promise<
  { skipped: true; reason: "busy_or_paused" } | { skipped: false; value: T }
> {
  // Each pipeline owns its own pause switch and lease. A paused card ledger
  // must not block asset, history, or any other independent sync domain.
  const { error: createError } = await db.from("bybit_sync_state")
    .upsert({ id, paused: false }, { onConflict: "id", ignoreDuplicates: true });
  if (createError) throw new Error("sync_state_create_failed");
  const { data: state, error: stateError } = await db.from("bybit_sync_state")
    .select("paused").eq("id", id).maybeSingle();
  if (stateError) throw new Error("sync_state_read_failed");
  if (!state || state.paused) return { skipped: true, reason: "busy_or_paused" };
  const now = Date.now();
  let owner = new Date(now + LEASE_MS).toISOString();
  const { data, error } = await db.from("bybit_sync_state").update({ lease_until: owner })
    .eq("id", id).eq("paused", false).or(`lease_until.is.null,lease_until.lt.${new Date(now).toISOString()}`)
    .select("id").maybeSingle();
  if (error) throw new Error("sync_lock_failed");
  if (!data) return { skipped: true, reason: "busy_or_paused" };

  let lost = false;
  let renewal: Promise<void> | undefined;
  const guard = () => {
    if (lost || Date.now() >= Date.parse(owner)) throw new Error("sync_lease_lost");
  };
  const timer = setInterval(() => {
    if (renewal || lost) return;
    renewal = (async () => {
      const next = new Date(Date.now() + LEASE_MS).toISOString();
      const { data: renewed, error: renewError } = await db.from("bybit_sync_state")
        .update({ lease_until: next }).eq("id", id).eq("lease_until", owner).eq("paused", false)
        .select("id").maybeSingle();
      if (renewError || !renewed) lost = true;
      else owner = next;
    })().catch(() => { lost = true; }).finally(() => { renewal = undefined; });
  }, RENEW_MS);
  let ok = false;
  let summary: Record<string, number | boolean | string> = {};
  try {
    const value = await run(guard);
    guard();
    ok = true;
    // Keep only known numeric counters; never serialize provider/customer payloads.
    if (value && typeof value === "object") {
      for (const key of ["saved", "accounts", "limited"] as const) {
        const n = (value as Record<string, unknown>)[key];
        if (typeof n === "number" && Number.isFinite(n)) summary[key] = n;
      }
    }
    return { skipped: false, value };
  } catch (error) {
    summary["error"] = bybitFailureCode(error);
    throw error;
  } finally {
    clearInterval(timer);
    await renewal;
    // Compare owner: a late response must NEVER unlock a successor's lease.
    const { error: releaseError } = await db.from("bybit_sync_state")
      .update({ lease_until: null, last_run_at: new Date().toISOString(), last_result: { ok, duration_ms: Date.now() - now, ...summary, ...runner() } })
      .eq("id", id).eq("lease_until", owner);
    if (releaseError) throw new Error("sync_release_failed");
  }
}

/** Which deployment wrote this cycle: more than one server syncing the same accounts must be visible. */
function runner(): { build: string; runner: string } {
  const env = typeof process === "undefined" ? {} : process.env;
  return { build: APP_BUILD_ID, runner: env["FLY_MACHINE_ID"] ? `fly-${env["FLY_MACHINE_ID"].slice(-6)}` : "other" };
}
