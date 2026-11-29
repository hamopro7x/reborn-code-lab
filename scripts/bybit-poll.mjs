// Production scheduler policy: obsolete environment values cannot restore a five-minute cadence.
export const REQUEST_TIMEOUT_MS = 120_000;
export function normalInterval(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.min(5_000, Math.max(3_000, n)) : 5_000;
}
export function retryDelay(interval, failures) {
  return Math.min(30_000, interval * 2 ** Math.min(failures, 3));
}

export function startBybitPoll({ url, secret, interval, fetchImpl = fetch, schedule = setTimeout, log = console.warn }) {
  const normal = normalInterval(interval);
  let failures = 0;
  const tick = async () => {
    const started = Date.now();
    let healthy = false;
    try {
      const response = await fetchImpl(url, {
        method: "POST", headers: { "Content-Type": "application/json", "x-sync-secret": secret },
        body: "{}", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const body = await response.json().catch(() => ({}));
      healthy = response.ok && (body?.ok === true || body?.skipped === true);
      if (!healthy) log(`[bybit-poll] unhealthy status=${response.status}`);
    } catch {
      log("[bybit-poll] request failed");
    } finally {
      failures = healthy ? 0 : failures + 1;
      // Start-to-start cadence, not work duration PLUS the polling interval.
      schedule(tick, Math.max(250, (healthy ? normal : retryDelay(normal, failures)) - (Date.now() - started)));
    }
  };
  schedule(tick, 1_000);
}