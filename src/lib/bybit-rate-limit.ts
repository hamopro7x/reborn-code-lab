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
    const wait = Number.isFinite(timestamp) ? Math.min(30_000, Math.max(5_000, timestamp - now)) : 5_000;
    this.cards.set(key, now + wait);
  }
}