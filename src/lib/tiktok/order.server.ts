import { canLinkTikTokOrder, ownsTikTokOrder } from "./order-rules";
import { ORDER_COOKIE } from "../order-cookie";
import { randomToken, hash } from "./crypto.server";

export const ORDER_TIKTOK_COOKIE = "mgpro_tiktok_order_nonce";
export async function ownedRechargeOrder(code: string) {
  const { getCookie, setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
  if (!ownsTikTokOrder(getCookie(ORDER_COOKIE), code)) throw new Error("افتح الطلب من نفس المتصفح اللي اشتريت منه");
  return rechargeOrder(code);
}
export async function rechargeOrder(code: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db: any = supabaseAdmin;
  const { data: order, error } = await db.from("orders").select("id,order_code,status,payment_screenshot").eq("order_code", code).maybeSingle();
  if (error || !order) throw new Error("تعذر الوصول للطلب");
  const { data: items, error: itemsError } = await db.from("order_items").select("product:products(category:categories(slug))").eq("order_id", order.id);
  if (itemsError) throw new Error("تعذر التحقق من باقة الشحن");
  const isRecharge = (items ?? []).some((i: any) => i.product?.category?.slug === "tiktok-coins");
  return { order, isRecharge, eligible: canLinkTikTokOrder(order, isRecharge), db };
}
export function orderTikTokCredentials() {
  const sandbox = process.env.TIKTOK_ENV === "sandbox";
  const clientKey = sandbox ? (process.env.TIKTOK_SANDBOX_CLIENT_KEY || process.env.TIKTOK_CLIENT_KEY) : process.env.TIKTOK_CLIENT_KEY;
  const clientSecret = sandbox ? (process.env.TIKTOK_SANDBOX_CLIENT_SECRET || process.env.TIKTOK_CLIENT_SECRET) : process.env.TIKTOK_CLIENT_SECRET;
  if (!clientKey || !clientSecret) throw new Error("تسجيل TikTok غير متاح حاليًا؛ تواصل مع إدارة الموقع");
  return { clientKey, clientSecret };
}
export function orderTikTokRedirect() { return process.env.TIKTOK_REDIRECT_URI || "https://mag-pro1.com/api/public/tiktok-oauth/callback"; }
export async function startOrderTikTok(code: string) {
  const { order, eligible, db } = await ownedRechargeOrder(code);
  if (!eligible) throw new Error("تسجيل TikTok متاح لطلب الشحن بعد رفع إثبات الدفع فقط");
  const { data: linked, error: linkError } = await db.from("tiktok_order_links").select("account_id").eq("order_id", order.id).maybeSingle();
  if (linkError) throw new Error("تعذر التحقق من حساب الطلب");
  if (linked) throw new Error("الطلب مرتبط بحساب TikTok بالفعل");
  const { clientKey } = orderTikTokCredentials();
  // Force the existing encryption key check before issuing a consent request.
  const { encrypt } = await import("./crypto.server");
  encrypt("order-link-check");
  const { setCookie } = await import("@tanstack/react-start/server");
  const state = "order." + randomToken();
  const nonce = randomToken();
  const { error } = await db.from("tiktok_order_oauth_states").insert({ state_hash: hash(state + ":" + nonce), order_id: order.id, expires_at: new Date(Date.now() + 600_000).toISOString() });
  if (error) throw new Error("تعذر بدء تسجيل TikTok");
  // Per-state cookie supports separate orders/tabs in the same browser.
  setCookie(ORDER_TIKTOK_COOKIE + "_" + hash(state).slice(0, 16), nonce, { httpOnly: true, secure: true, sameSite: "lax", path: "/api/public/tiktok-oauth", maxAge: 600 });
  const url = new URL("https://www.tiktok.com/v2/auth/authorize/");
  url.search = new URLSearchParams({ client_key: clientKey, response_type: "code", scope: "user.info.basic", redirect_uri: orderTikTokRedirect(), state }).toString();
  return { url: url.toString() };
}
export async function finishOrderTikTok(request: Request) {
  const url = new URL(request.url);
  const state = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("code") ?? "";
  if (!/^order\.[A-Za-z0-9_-]{40,60}$/.test(state) || !code || code.length > 2000 || url.searchParams.has("error")) return new Response("طلب تسجيل TikTok غير صالح أو تم إلغاؤه؛ ارجع لطلبك وحاول تاني", { status: 400, headers: { "Cache-Control": "no-store" } });
  const { getCookie, deleteCookie } = await import("@tanstack/react-start/server");
  const cookieName = ORDER_TIKTOK_COOKIE + "_" + hash(state).slice(0, 16);
  const nonce = getCookie(cookieName);
  if (!nonce) return new Response("ابدأ تسجيل TikTok من طلبك في نفس المتصفح", { status: 400, headers: { "Cache-Control": "no-store" } });
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db: any = supabaseAdmin;
  const stateHash = hash(state + ":" + nonce);
  const { data: session, error } = await db.from("tiktok_order_oauth_states").select("order_id").eq("state_hash", stateHash).is("used_at", null).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (error || !session) return new Response("انتهت جلسة تسجيل TikTok؛ ابدأ من طلبك تاني", { status: 400, headers: { "Cache-Control": "no-store" } });
  const { data: order } = await db.from("orders").select("order_code").eq("id", session.order_id).maybeSingle();
  if (!order || !ownsTikTokOrder(getCookie(ORDER_COOKIE), order.order_code)) return new Response("غير مصرح بربط الطلب", { status: 403, headers: { "Cache-Control": "no-store" } });
  const destination = "/order/" + encodeURIComponent(order.order_code);
  try {
    const current = await rechargeOrder(order.order_code);
    if (!current.eligible) throw new Error("ineligible");
    const { data: claimed, error: claimError } = await db.from("tiktok_order_oauth_states").update({ used_at: new Date().toISOString() }).eq("state_hash", stateHash).is("used_at", null).gt("expires_at", new Date().toISOString()).select("order_id").maybeSingle();
    if (claimError || !claimed) throw new Error("used_session");
    const { linkTikTokByCode } = await import("./link.server");
    const linked = await linkTikTokByCode({ code, redirectUris: [orderTikTokRedirect()], ...orderTikTokCredentials(), userId: null });
    const { error: saveError } = await db.rpc("tiktok_finish_order_link", { p_state_hash: stateHash, p_account_id: linked.accountId });
    if (saveError) throw new Error("order_save_failed");
    deleteCookie(cookieName, { path: "/api/public/tiktok-oauth", httpOnly: true, secure: true, sameSite: "lax" });
    return new Response(null, { status: 303, headers: { Location: destination + "?tiktok=linked", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  } catch {
    return new Response(null, { status: 303, headers: { Location: destination + "?tiktok=failed", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  }
}
