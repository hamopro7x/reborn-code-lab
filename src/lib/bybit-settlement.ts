/**
 * Bybit clearing copies of an earlier record, never a new charge:
 * side 3 = purchase settlement; side 13 = next-day ATM clearing of a side-21
 * ATM withdrawal (new ids, cryptoSold false, absent from Bybit's own history).
 */
export const SETTLEMENT_COPY_SIDES = new Set(["3", "13"]);
export const SETTLEMENT_COPY_FILTER = "detail->>side.is.null,detail->>side.not.in.(3,13)";

/** Bybit ids are snowflakes: the high bits are milliseconds since this epoch. */
const SNOWFLAKE_EPOCH_MS = 1288834974657n;
const LATE_POSTING_MS = 10 * 60_000;
const AUTH_SIDES = new Set(["", "1"]);

/** When the purchase behind a record really started, read from its lifecycle id. */
export function lifecycleStartMs(lifecycleId: unknown): number | null {
  const id = String(lifecycleId ?? "").trim();
  if (!/^\d{16,20}$/.test(id)) return null;
  const ms = Number((BigInt(id) >> 22n) + SNOWFLAKE_EPOCH_MS);
  // Ignore ids that do not decode to a plausible moment (not a snowflake).
  return ms > 1_500_000_000_000 && ms < 4_000_000_000_000 ? ms : null;
}

/**
 * Clearing also re-posts an earlier purchase as a NEW authorisation-side record:
 * new txnId, new time, same amount, but the lifecycle id of the original
 * purchase. A real purchase is recorded within seconds of its lifecycle start,
 * so a purchase-side record far behind its lifecycle is a copy, never a charge.
 * Reversals and refunds legitimately arrive late and are never matched here.
 */
export function isLatePurchasePosting(raw: any): boolean {
  if (!AUTH_SIDES.has(String(raw?.side ?? "").trim())) return false;
  const started = lifecycleStartMs(raw?.consumeIdLifecycle);
  const posted = Number(raw?.txnCreate ?? 0);
  return started != null && posted > 0 && posted - started > LATE_POSTING_MS;
}

/** Same rule for an archived row, whose provider payload is kept verbatim in detail.raw. */
export function storedLatePurchasePosting(row: { detail?: any }): boolean {
  try {
    const raw = row?.detail?.raw;
    return isLatePurchasePosting(typeof raw === "string" ? JSON.parse(raw) : raw);
  } catch {
    return false;
  }
}
