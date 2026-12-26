import { afterEach, expect, it, vi } from "vitest";
import { handleTikTokWorker } from "./worker.server";
afterEach(() => vi.unstubAllEnvs());
it("rejects callers without the worker credential before touching the database", async () => {
  vi.stubEnv("TIKTOK_BROWSER_ENABLED", "true"); vi.stubEnv("TIKTOK_WORKER_TOKEN", "test-only-token-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
  const response = await handleTikTokWorker(new Request("https://example.test/api/public/tiktok-worker", { method: "POST", body: '{"action":"claim"}' }));
  expect(response.status).toBe(401); expect(response.headers.get("Cache-Control")).toBe("no-store"); expect(await response.text()).toBe("{}");
});
it("fails closed when the feature or server secret is missing", async () => {
  vi.stubEnv("TIKTOK_BROWSER_ENABLED", "false"); vi.stubEnv("TIKTOK_WORKER_TOKEN", "");
  expect((await handleTikTokWorker(new Request("https://example.test", { method: "POST", headers: { authorization: "Bearer " } }))).status).toBe(401);
});
