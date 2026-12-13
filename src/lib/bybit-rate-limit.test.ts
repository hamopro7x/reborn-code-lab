import { describe, expect, it } from "vitest";
import { BybitRateGuard, bybitFailureCode, isBybitRateLimited } from "./bybit-rate-limit";

describe("Bybit polling rate protection", () => {
  it("honours per-card reset without pausing other accounts", () => {
    const guard = new BybitRateGuard();
    guard.cardLimited("account-a", "9000", 1000);
    expect(() => guard.checkCard("account-a", 8999)).toThrow("rate limited");
    expect(() => guard.checkCard("account-b", 2000)).not.toThrow();
    expect(() => guard.checkCard("account-a", 9000)).not.toThrow();
  });
  it("a limit without a reset time pauses the account for less than one polling cycle", () => {
    const guard = new BybitRateGuard();
    guard.cardLimited("account-a", null, 1000);
    expect(() => guard.checkCard("account-a", 2999)).toThrow("rate limited");
    expect(() => guard.checkCard("account-a", 3000)).not.toThrow(); // next 3s cycle is free again
    guard.cardLimited("account-a", "1400", 1000);
    expect(() => guard.checkCard("account-a", 1500)).not.toThrow();
  });
  it("classifies rate limits apart from real failures without leaking text", () => {
    expect(isBybitRateLimited(new Error("Bybit card rate limited"))).toBe(true);
    expect(isBybitRateLimited(new Error("Bybit rate limited: too many"))).toBe(true);
    expect(isBybitRateLimited(new Error("Bybit 10003: bad key"))).toBe(false);
    expect(bybitFailureCode(new Error("Bybit 10003: API key is invalid abc"))).toBe("bybit_10003");
    expect(bybitFailureCode(new Error("Bybit HTTP 502"))).toBe("bybit_http_502");
    expect(bybitFailureCode(new Error("recent_account_sync_failed:rate_limited"))).toBe("recent_account_sync_failed");
    expect(bybitFailureCode(new Error("duplicate key value (customer@example.com)"))).toBe("error");
  });
  it("stops all Bybit requests for ten minutes on explicit IP rate ban only", () => {
    const guard = new BybitRateGuard();
    guard.ipResponse(403, "access too frequent", 1000);
    expect(() => guard.checkIp(600999)).toThrow("rate limited");
    expect(() => guard.checkIp(601000)).not.toThrow();
    guard.ipResponse(403, "IP access restricted", 601000);
    expect(() => guard.checkIp(601001)).not.toThrow();
  });
});