import { createServerFn } from "@tanstack/react-start";

export const getStoreTikTokAccount = createServerFn({ method: "GET" }).handler(async () => {
  const { storeTikTokAccount } = await import("./tiktok/store-qr.server");
  return storeTikTokAccount();
});
export const startStoreTikTokLogin = createServerFn({ method: "POST" }).handler(async () => {
  const { startStoreTikTokQr } = await import("./tiktok/store-qr.server");
  return startStoreTikTokQr();
});
export const checkStoreTikTokLogin = createServerFn({ method: "POST" }).handler(async () => {
  const { checkStoreTikTokQr } = await import("./tiktok/store-qr.server");
  return checkStoreTikTokQr();
});