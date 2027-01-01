import { describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

function firstDelay(url, interval) {
  const dir = mkdtempSync(join(tmpdir(), "mgpro-sync-policy-"));
  try {
    // No network or real sleeps: run the production shell against isolated command fixtures.
    writeFileSync(join(dir, "curl"), '#!/bin/sh\nprintf 200\n', { mode: 0o755 });
    writeFileSync(join(dir, "sleep"), '#!/bin/sh\nprintf "%s" "$1" > "$FIXTURE_DELAY"\nexit 42\n', { mode: 0o755 });
    const result = spawnSync("sh", [resolve("selfhost/sync-loop.sh")], { env: {
      ...process.env, PATH: `${dir}:${process.env.PATH}`, FIXTURE_DELAY: join(dir, "delay"),
      SYNC_HOOK_SECRET: "isolated-fixture", SYNC_URL: url, SYNC_INTERVAL_SECONDS: interval,
    }, encoding: "utf8", timeout: 10000 });
    expect(result.status).toBe(42);
    expect(result.stdout).not.toContain("isolated-fixture");
    return Number(readFileSync(join(dir, "delay"), "utf8"));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

describe("VPS scheduler runtime policy", () => {
  it("clamps the old five-minute Bybit setting in the actual shell", () => {
    const delay = firstDelay("http://fixture/api/public/hooks/bybit-ledger-sync", "300");
    // The loop subtracts real command runtime from its target cadence, so a
    // second-boundary crossing can legitimately produce 4 instead of 5.
    expect(delay).toBeGreaterThanOrEqual(1);
    expect(delay).toBeLessThanOrEqual(5);
  });
  it("keeps the existing thirty-second mail scheduler unchanged", () => {
    expect(firstDelay("http://fixture/api/public/hooks/mail-sync", "30")).toBe(30);
  });
  it("handles invalid Bybit interval values safely", () => {
    const delay = firstDelay("http://fixture/api/public/hooks/bybit-ledger-sync", "invalid");
    expect(delay).toBeGreaterThanOrEqual(1);
    expect(delay).toBeLessThanOrEqual(5);
  });
  it("ships every imported Fly scheduler module in the runtime image", () => {
    expect(readFileSync("Dockerfile", "utf8")).toMatch(/COPY --from=build \/app\/scripts\/bybit-poll.mjs .\/scripts\/bybit-poll.mjs/);
  });
});