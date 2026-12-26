import { beforeEach, afterEach, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ exists: true, writes: [] as Array<{ table: string; operation: string; patch: Record<string, unknown> }> }));
vi.mock("./crypto.server", () => ({ encrypt: () => "encrypted-test-only" }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  from(table: string) {
    const q = {
      select: () => q, eq: () => q,
      maybeSingle: async () => ({ data: state.exists ? { id: "existing-account" } : null, error: null }),
      update: (patch: Record<string, unknown>) => { state.writes.push({ table, operation: "update", patch }); return q; },
      insert: (patch: Record<string, unknown>) => { state.writes.push({ table, operation: "insert", patch }); return q; },
      upsert: async (patch: Record<string, unknown>) => { state.writes.push({ table, operation: "upsert", patch }); return { error: null }; },
      single: async () => ({ data: { id: state.exists ? "existing-account" : "new-account" }, error: null }),
    }; return q;
  },
} }));
import { linkTikTokByCode } from "./link.server";
beforeEach(() => {
  state.exists = true; state.writes = [];
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json({ access_token: "test-access", refresh_token: "test-refresh", open_id: "test-open", expires_in: 3600, refresh_expires_in: 3600, scope: "user.info.basic" }))
    .mockResolvedValueOnce(Response.json({ error: { code: "ok" }, data: { user: { open_id: "test-open", display_name: "Test Customer" } } })));
});
afterEach(() => vi.unstubAllGlobals());
const input = { code: "test-code", redirectUris: ["https://example.test/callback"], clientKey: "test-key", clientSecret: "test-secret" };
it("preserves original admin linkage when a guest links an existing account", async () => {
  expect((await linkTikTokByCode({ ...input, userId: null })).accountId).toBe("existing-account");
  expect(state.writes[0]?.operation).toBe("update");
  expect(state.writes[0]?.patch).not.toHaveProperty("linked_by");
  expect(state.writes[1]?.patch.access_token_ciphertext).toBe("encrypted-test-only");
});
it("creates an independent customer account without inventing an app user", async () => {
  state.exists = false;
  expect((await linkTikTokByCode({ ...input, userId: null })).accountId).toBe("new-account");
  expect(state.writes[0]?.operation).toBe("insert");
  expect(state.writes[0]?.patch).not.toHaveProperty("linked_by");
});
it("keeps normal admin linking attributed to the authenticated admin", async () => {
  await linkTikTokByCode({ ...input, userId: "admin-user" });
  expect(state.writes[0]?.patch.linked_by).toBe("admin-user");
});
