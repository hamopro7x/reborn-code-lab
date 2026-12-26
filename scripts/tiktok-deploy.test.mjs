import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { load } from "js-yaml";

describe("TikTok worker deployment isolation", () => {
  it("never deploys the website merely because source edits reach main", () => {
    const config = load(readFileSync(".github/workflows/deploy-fly.yml", "utf8"));
    expect(config.on.push.tags).toEqual(["deploy-*"]);
    expect(config.on.push.branches).toBeUndefined();
    expect(config.on).toHaveProperty("workflow_dispatch");
  });

  it("keeps the browser in m-hamo without exposing it or changing website sizing", () => {
    const config = readFileSync("fly.toml", "utf8");
    expect(config).toContain("app = 'm-hamo'");
    expect(config).toContain("app = 'node scripts/fly-start.mjs'");
    expect(config).toContain("tiktok-worker = 'node worker/tiktok-charger/main.mjs'");
    expect(config).toContain("TIKTOK_PAYMENT_ENABLED = 'false'");
    expect(config).toContain("processes = ['app']");
    expect(config).toContain("memory = '512mb'");
    expect(config).toContain("memory = '1gb'");
    expect(config).toContain("processes = ['tiktok-worker']");
    expect(existsSync(".github/workflows/deploy-tiktok-worker.yml")).toBe(false);
    expect(existsSync("worker/tiktok-charger/fly.toml")).toBe(false);
  });

  it("ships Chromium and the worker in the same root image", () => {
    const dockerfile = readFileSync("Dockerfile", "utf8");
    expect(dockerfile).toContain("AS tiktok-worker");
    expect(dockerfile).toContain("npx playwright install --with-deps chromium");
    expect(dockerfile).toContain("COPY --from=tiktok-worker /app/worker/tiktok-charger");
    expect(dockerfile).toContain("COPY --from=tiktok-worker /ms-playwright");
    expect(dockerfile.split("AS runtime")[1]).toContain("install-deps chromium");
  });
});
