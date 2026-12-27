import { beforeEach, afterEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ cookies: new Map<string, string>(), link: vi.fn() }));
vi.mock("@tanstack/react-start/server", () => ({
  getCookie: (key: string) => mocks.cookies.get(key),
  setCookie: (key: string, value: string) => mocks.cookies.set(key, value),
  deleteCookie: (key: string) => mocks.cookies.delete(key), setResponseHeader: vi.fn(),
}));
vi.mock("./link.server", () => ({ linkTikTokByCode: mocks.link }));
import { encrypt, decrypt } from "./crypto.server";
import { startStoreTikTokQr, checkStoreTikTokQr, storeTikTokAccount } from "./store-qr.server";
beforeEach(() => {
  mocks.cookies.clear(); mocks.link.mockReset();
  vi.stubEnv("TIKTOK_TOKEN_ENCRYPTION_KEY", Buffer.alloc(32, 1).toString("base64"));
  vi.stubEnv("TIKTOK_CLIENT_KEY", "fixture-key"); vi.stubEnv("TIKTOK_CLIENT_SECRET", "fixture-secret");
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
async function begin() {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ scan_qrcode_url: "aweme://authorize?client_ticket=", token: "fixture-token" })));
  const result = await startStoreTikTokQr();
  const session = JSON.parse(decrypt(mocks.cookies.get("mgpro_store_tiktok_qr")!));
  return { result, session };
}
it("starts without a purchase or staff identity and requests only basic scope", async () => {
  const { result } = await begin();
  expect(result.qrUrl).toContain("client_ticket="); expect(result).not.toHaveProperty("session");
  const body = vi.mocked(fetch).mock.calls[0]?.[1]?.body as URLSearchParams;
  expect(body.get("scope")).toBe("user.info.basic");
});
it("cannot poll another browser's QR without its protected cookie", async () => {
  await begin(); mocks.cookies.clear();
  expect(await checkStoreTikTokQr()).toEqual({ status: "expired" }); expect(mocks.link).not.toHaveBeenCalled();
});
it("rejects a foreign ticket without saving any account", async () => {
  await begin(); vi.mocked(fetch).mockResolvedValue(Response.json({ status: "confirmed", client_ticket: "foreign", code: "code" }));
  expect((await checkStoreTikTokQr()).status).toBe("failed"); expect(mocks.link).not.toHaveBeenCalled();
});
it("stores only a provider-confirmed account and consumes the QR cookie", async () => {
  const { session } = await begin();
  vi.mocked(fetch).mockResolvedValue(Response.json({ status: "confirmed", client_ticket: session.ticket, code: "code" }));
  mocks.link.mockResolvedValue({ accountId: "fixture-id", displayName: "Fixture Customer" });
  expect(await checkStoreTikTokQr()).toEqual({ status: "linked", name: "Fixture Customer" });
  expect(mocks.link.mock.calls[0]?.[0].userId).toBeNull();
  expect(storeTikTokAccount()).toEqual({ name: "Fixture Customer" });
  expect((await checkStoreTikTokQr()).status).toBe("expired");
});
it("rejects tampered and expired identity cookies", () => {
  mocks.cookies.set("mgpro_store_tiktok_account", "tampered"); expect(storeTikTokAccount()).toBeNull();
  mocks.cookies.set("mgpro_store_tiktok_account", encrypt(JSON.stringify({ purpose: "store-account", id: "id", name: "name", expires: 1 })));
  expect(storeTikTokAccount()).toBeNull();
});
it("does not claim success or repeat exchange when saving fails", async () => {
  const { session } = await begin();
  vi.mocked(fetch).mockResolvedValue(Response.json({ status: "confirmed", client_ticket: session.ticket, code: "code" }));
  mocks.link.mockRejectedValue(new Error("failed"));
  expect((await checkStoreTikTokQr()).status).toBe("failed"); expect(storeTikTokAccount()).toBeNull();
  expect((await checkStoreTikTokQr()).status).toBe("expired"); expect(mocks.link).toHaveBeenCalledTimes(1);
});