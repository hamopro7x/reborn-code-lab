import { useEffect } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { refreshBybitViews } from "./bybit-refresh";

const loops = new WeakMap<QueryClient, { users: number; stop: () => void }>();

/**
 * Read-only fallback for the three DB-backed views. Server schedulers own ingestion.
 * One loop per QueryClient, active queries only, no provider calls from the browser.
 * Works even when tables are not enabled in the Realtime publication.
 */
export function useLedgerAutoSync(enabled = true, intervalMs = 5_000) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    const existing = loops.get(qc);
    if (existing) {
      existing.users++;
      return () => { if (--existing.users === 0) { existing.stop(); loops.delete(qc); } };
    }
    let cancelled = false;
    let running = false;
    const run = async () => {
      if (cancelled || running || document.visibilityState === "hidden") return;
      running = true;
      try {
        await refreshBybitViews(qc);
      } catch {
        // Query owns retries/errors; retain confirmed rows and keep future polls alive.
      } finally {
        running = false;
      }
    };
    const timer = window.setInterval(run, Math.min(5_000, Math.max(3_000, intervalMs)));
    const onVisible = () => {
      if (document.visibilityState === "visible") void run();
    };
    document.addEventListener("visibilitychange", onVisible);
    const loop = { users: 1, stop: () => {
      cancelled = true; window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    } };
    loops.set(qc, loop);
    return () => { if (--loop.users === 0) { loop.stop(); loops.delete(qc); } };
  }, [enabled, intervalMs, qc]);
}
