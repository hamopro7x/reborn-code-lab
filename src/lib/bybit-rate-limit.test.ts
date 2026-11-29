import { describe, expect, it } from "vitest";
import { BybitRateGuard } from "./bybit-rate-limit";

describe("Bybit polling rate protection", () => {
  it("honours per-card reset without pausing other accounts", () => {
    const guard = new BybitRateGuard();
    guard.cardLimited("account-a", "9000", 1000);
    expect(() => guard.checkCard("account-a", 8999)).toThrow("rate limited");
    expect(() => guard.checkCard("account-b", 2000)).not.toThrow();
    expect(() => guard.checkCard("account-a", 9000)).not.toThrow();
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