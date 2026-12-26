import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { load } from "js-yaml";

describe("TikTok worker deployment isolation", () => {
  it("never deploys the website merely because source edits reach main", () => {
    const config = load(readFileSync(".github/workflows/deploy-fly.yml", "utf8"));
    expect(config.on.push.tags).toEqual(["deploy-*"]);
    expect(config.on.push.branches).toBeUndefined();
    expect(config.on).toHaveProperty("workflow_dispatch");
  });
  it("requires a manual worker deployment and a separate credential", () => {
    const config = load(readFileSync(".github/workflows/deploy-tiktok-worker.yml", "utf8"));
    expect(Object.keys(config.on)).toEqual(["workflow_dispatch"]);
    const steps = config.jobs["deploy-worker"].steps;
    const validation = steps.find((s) => s.name === "Validate isolated deployment");
    expect(validation.run).toContain('$WORKER_APP" == "m-hamo"');
    expect(validation.env.FLY_API_TOKEN).toBe("${{ secrets.FLY_TIKTOK_WORKER_API_TOKEN }}");
    const deploy = steps.find((s) => s.name === "Deploy worker with payments disabled");
    expect(deploy["working-directory"]).toBe("worker/tiktok-charger");
    expect(deploy.run).toContain('--app "$WORKER_APP"');
  });
});