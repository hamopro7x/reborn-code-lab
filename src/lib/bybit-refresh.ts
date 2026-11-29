import type { QueryClient } from "@tanstack/react-query";
import { refreshQueries } from "./refresh-queries";

/** One refresh contract for saved card/ledger/assignment changes, never a provider fetch. */
export const BYBIT_LIVE_KEYS = [
  "bybit-ledger", "bybit-card", "bybit-spend-totals", "bybit-overview",
  "my-shift-txns", "emp-shift-txns", "shift-txns", "work-sheet-summary",
  "admin-employee-shifts", "my-work-state", "emp-work-state", "emp-archive",
  "work-transfers", "shift-transfers", "work-p2p-open", "my-shift-p2p", "emp-shift-p2p", "shift-p2p",
] as const;

export function refreshBybitViews(client: QueryClient) {
  return refreshQueries(client, BYBIT_LIVE_KEYS.map((key) => [key]));
}