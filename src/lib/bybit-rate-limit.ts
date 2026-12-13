/** Provider cooldowns contain no persisted credentials and never log request/response bodies. */
export class BybitRateGuard {
  private ipUntil = 0;
  private cards = new Map<string, number>();
  checkIp(now = Date.now()) {
    if (now < this.ipUntil) throw new Error("Bybit IP rate limited");
  }
  checkCard(key: string, now = Date.now()) {
    this.checkIp(now);
    if (now < (this.cards.get(key) ?? 0)) throw new Error("Bybit card rate limited");
    this.cards.delete(key);
  }
  ipResponse(status: number, text: string, now = Date.now()) {
    // Bybit documents a mandatory >=10-minute stop after this specific IP ban.
    if (status === 403 && /access too frequent/i.test(text)) this.ipUntil = now + 600_000;
  }
  cardLimited(key: string, reset: string | null, now = Date.now()) {
    const timestamp = Number(reset);
    // Exactly the provider's reset, never a fixed pause longer than one polling cycle:
    // a 5s minimum made the very next cycle fail for the whole account.
    const wait = Number.isFinite(timestamp) && timestamp > now ? Math.min(30_000, Math.max(500, timestamp - now)) : 2_000;
    this.cards.set(key, now + wait);
  }
}

/** Our own cooldown or the provider's rate-limit answer; a skipped call, not a broken sync. */
export function isBybitRateLimited(error: unknown): boolean {
  return /^Bybit (card |IP )?rate limited|^Bybit HTTP 429|^Bybit 10006:/.test(String((error as Error)?.message ?? error ?? ""));
}

/** Short, fixed-shape failure code for the sync state row; never provider or database text. */
export function bybitFailureCode(error: unknown): string {
  const message = String((error as Error)?.message ?? error ?? "");
  if (isBybitRateLimited(error)) return "rate_limited";
  return /^Bybit HTTP \d{3}/.exec(message)?.[0].replace(/ /g, "_").toLowerCase()
    ?? /^Bybit (\d+):/.exec(message)?.[0].replace(/\D/g, "").replace(/^/, "bybit_")
    ?? /^[a-z_]{3,40}(?=$|:)/.exec(message)?.[0]
    ?? (/timeout|aborted/i.test(message) ? "timeout" : "error");
}
