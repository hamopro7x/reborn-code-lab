import { createFileRoute } from "@tanstack/react-router";

/**
 * Background ledger sync. Called by the always-on Node/VPS scheduler, so new transactions land in the central ledger with no
 * manual action. Bybit exposes no webhook for card activity, so this is the
 * fastest safe polling hop.
 *
 * Safety rules baked in:
 * - single-flight lease in `bybit_sync_state` so concurrent hops exit early
 * - bounded work per run (one recent page per account + one backfill chunk)
 * - idempotent writes (both tables upsert on the provider's own id)
 * - reads are the source of truth; the central ledger is never re-graded
 */
export const Route = createFileRoute("/api/public/hooks/bybit-ledger-sync")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Scheduler-only endpoint: requires a private shared secret in
        // `x-sync-secret`. There is no publishable/anon-key fallback, since that
        // key ships in the browser bundle and would authenticate anyone.
        const hookSecret = process.env["SYNC_HOOK_SECRET"] ?? "";
        if (!hookSecret) {
          return json({ error: "sync_hook_not_configured" }, 503);
        }
        // Constant-time comparison (same helper the mail hook uses).
        const { timingSafeEqual } = await import("@/lib/mail/crypto.server");
        if (!timingSafeEqual(request.headers.get("x-sync-secret") ?? "", hookSecret)) {
          return json({ error: "unauthorized" }, 401);
        }

        try {
          // Lock lives in the shared entry point, including authenticated manual callers.
          const mod = await import("@/lib/bybit.server");
          const recent = await mod.syncAllRecent();
          mod.runDeepSyncIfDue();
          return json({ ok: true, ...recent });
        } catch {
          // No provider response bodies/credential details in logs or state.
          console.warn("[bybit-sync] recent cycle failed");
          return json({ ok: false, error: "recent_sync_failed" }, 503);
        }
      },
    },
  },
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
