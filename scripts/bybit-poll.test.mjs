import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { normalInterval, retryDelay, startBybitPoll } from "./bybit-poll.mjs";

describe("always-on Bybit scheduler", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(0); });
  afterEach(() => vi.useRealTimers());
  it("clamps the old five-minute environment value to five seconds", () => {
    expect(normalInterval("300000")).toBe(5000);
    expect(normalInterval("3000")).toBe(3000);
    expect(normalInterval("100")).toBe(3000);
    for (const value of [undefined, "invalid", "0", "-1", "Infinity"]) expect(normalInterval(value)).toBe(5000);
  });
  it("bounds error-only backoff at thirty seconds", () => {
    expect(retryDelay(5000, 1)).toBe(10000);
    expect(retryDelay(5000, 10)).toBe(30000);
  });
  it("ingests a new provider row within one normal cycle without an open browser", async () => {
    let provider = [];
    let stored = [];
    const fetchImpl = vi.fn(async () => { stored = [...provider]; return Response.json({ ok: true }); });
    startBybitPoll({ url: "http://fixture/sync", secret: "fixture", interval: "300000", fetchImpl });
    await vi.advanceTimersByTimeAsync(1000);
    provider = [{ id: "new", accountId: "a" }];
    await vi.advanceTimersByTimeAsync(4999);
    expect(stored).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(stored).toEqual([{ id: "new", accountId: "a" }]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
  it("never overlaps slow HTTP cycles and subtracts work time from the normal cadence", async () => {
    let finish;
    const fetchImpl = vi.fn(() => new Promise((resolve) => { finish = resolve; }));
    startBybitPoll({ url: "http://fixture/sync", secret: "fixture", fetchImpl });
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(20000);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    finish?.(Response.json({ ok: true }));
    await vi.advanceTimersByTimeAsync(249);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
  it("recovers after network failure and ok:false, then returns to five seconds", async () => {
    const fetchImpl = vi.fn().mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(Response.json({ ok: false }, { status: 503 }))
      .mockImplementation(async () => Response.json({ ok: true }));
    const log = vi.fn();
    startBybitPoll({ url: "http://fixture/sync", secret: "fixture", fetchImpl, log });
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(10000);
    await vi.advanceTimersByTimeAsync(20000);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(5000);
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    expect(log.mock.calls.flat().join(" ")).not.toContain("fixture");
  });
});