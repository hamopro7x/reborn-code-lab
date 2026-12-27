import { getCookie, setCookie, deleteCookie, setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { decrypt, encrypt, randomToken } from "./crypto.server";
import { parseQrRedirect, qrRedirectOrder, qrStep, withClientTicket } from "./qr-rules";

const QR_COOKIE = "mgpro_store_tiktok_qr";
const ACCOUNT_COOKIE = "mgpro_store_tiktok_account";
const options = { httpOnly: true, secure: true, sameSite: "none" as const, partitioned: true, path: "/" };
const qrSchema = z.object({ purpose: z.literal("store-qr"), token: z.string().min(1), ticket: z.string().min(1), expires: z.number() });
const accountSchema = z.object({ purpose: z.literal("store-account"), id: z.string().min(1), name: z.string(), expires: z.number() });
function credentials() {
  const clientKey = process.env.TIKTOK_CLIENT_KEY;
  const clientSecret = process.env.TIKTOK_CLIENT_SECRET;
  if (!clientKey || !clientSecret) throw new Error("تسجيل TikTok غير مجهز على السيرفر الحالي");
  return { clientKey, clientSecret };
}
function privateResponse() { setResponseHeader("Cache-Control", "private, no-store"); }
async function provider(path: string, fields: Record<string, string>) {
  const response = await fetch("https://open.tiktokapis.com/v2/oauth/" + path + "/", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields), signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error("تعذر الوصول إلى TikTok؛ حاول بعد قليل");
  const json = await response.json();
  return json?.data ?? json;
}

/** Only this browser's verified account is returned; no public account listing. */
export function storeTikTokAccount() {
  privateResponse();
  try {
    const account = accountSchema.parse(JSON.parse(decrypt(getCookie(ACCOUNT_COOKIE) ?? "")));
    return account.expires > Date.now() ? { name: account.name } : null;
  } catch { return null; }
}

export async function startStoreTikTokQr() {
  privateResponse();
  const { clientKey } = credentials();
  // Validate the existing encryption key before contacting TikTok.
  encrypt("store-qr-check");
  const ticket = randomToken(24);
  const body = await provider("get_qrcode", { client_key: clientKey, scope: "user.info.basic", state: randomToken(16) });
  if (typeof body?.scan_qrcode_url !== "string" || typeof body?.token !== "string") throw new Error("TikTok رفض إنشاء الكود؛ حاول بعد قليل");
  setCookie(QR_COOKIE, encrypt(JSON.stringify({ purpose: "store-qr", token: body.token, ticket, expires: Date.now() + 600_000 })), { ...options, maxAge: 600 });
  return { qrUrl: withClientTicket(body.scan_qrcode_url, ticket) };
}

export async function checkStoreTikTokQr(): Promise<{ status: "wait" | "scanned" | "expired" | "linked" | "failed"; name?: string; message?: string }> {
  privateResponse();
  let session: z.infer<typeof qrSchema>;
  try { session = qrSchema.parse(JSON.parse(decrypt(getCookie(QR_COOKIE) ?? ""))); }
  catch { return { status: "expired" }; }
  if (session.expires <= Date.now()) return { status: "expired" };
  const { clientKey, clientSecret } = credentials();
  let reply;
  try { reply = await provider("check_qrcode", { client_key: clientKey, client_secret: clientSecret, token: session.token }); }
  catch { return { status: "wait" }; }
  const step = qrStep(reply, session.ticket);
  if (step !== "confirmed") return { status: step };
  const parsed = parseQrRedirect(reply);
  if (!parsed) return { status: "failed", message: "TikTok لم يرجع موافقة صالحة؛ اطلب كود جديد" };
  // TikTok authorization codes are single-use. Never retry an uncertain exchange.
  deleteCookie(QR_COOKIE, options);
  try {
    const { linkTikTokByCode } = await import("./link.server");
    const linked = await linkTikTokByCode({ code: parsed.code, clientKey, clientSecret, userId: null,
      redirectUris: qrRedirectOrder(process.env.TIKTOK_REDIRECT_URI || "https://mag-pro1.com/api/public/tiktok-oauth/callback", parsed.redirectBase) });
    setCookie(ACCOUNT_COOKIE, encrypt(JSON.stringify({ purpose: "store-account", id: linked.accountId, name: linked.displayName, expires: Date.now() + 30 * 86400_000 })), { ...options, maxAge: 30 * 86400 });
    return { status: "linked", name: linked.displayName };
  } catch { return { status: "failed", message: "تعذر إكمال تسجيل TikTok؛ اطلب كود جديد" }; }
}