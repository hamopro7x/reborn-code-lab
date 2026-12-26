import { decrypt, encrypt, hash, randomToken } from "./crypto.server";
import { orderTikTokCredentials, orderTikTokRedirect, ownedRechargeOrder } from "./order.server";
import { parseQrRedirect, qrRedirectOrder, qrStep, withClientTicket } from "./qr-rules";

const API = "https://open.tiktokapis.com";
const SCOPE = "user.info.basic";
const QR_LIFETIME_MS = 10 * 60_000;
// The saved claim outlives the code so a confirmation at the last second can still be stored.
const CLAIM_LIFETIME_MS = 15 * 60_000;
const claimHash = (ticket: string) => hash("order-qr:" + ticket);
const clean = (v: unknown, n = 60) => String(v ?? "").replace(/[^a-zA-Z0-9_.-]/g, "").slice(0, n);

export type OrderQrCheck = { status: "wait" | "scanned" | "expired" | "linked" | "failed"; name?: string; message?: string };

/** Official TikTok sign-in code for one customer order, shown inside the order page. */
export async function startOrderTikTokQr(code: string) {
  const { order, eligible, db } = await ownedRechargeOrder(code);
  if (!eligible) throw new Error("تسجيل TikTok متاح لطلب الشحن بعد رفع إثبات الدفع فقط");
  const { data: linked, error: linkError } = await db.from("tiktok_order_links").select("account_id").eq("order_id", order.id).maybeSingle();
  if (linkError) throw new Error("تعذر التحقق من حساب الطلب");
  if (linked) throw new Error("الطلب مرتبط بحساب TikTok بالفعل");
  const { clientKey } = orderTikTokCredentials();
  const ticket = randomToken(24);
  // Fails here, before asking TikTok, when the encryption key is not configured.
  encrypt("order-qr-check");
  let json: any;
  try {
    const res = await fetch(API + "/v2/oauth/get_qrcode/", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(15_000),
      body: new URLSearchParams({ client_key: clientKey, scope: SCOPE, state: randomToken(16) }),
    });
    json = await res.json();
  } catch { throw new Error("تعذر الوصول إلى TikTok؛ حاول مرة أخرى"); }
  const body = json?.data ?? json;
  if (!body?.scan_qrcode_url || !body?.token) {
    console.error("TikTok order get_qrcode rejected:", clean(json?.error), clean(json?.log_id, 50));
    throw new Error("TikTok رفض إنشاء كود الدخول؛ حاول مرة أخرى بعد قليل");
  }
  const { error } = await db.from("tiktok_order_oauth_states").insert({ state_hash: claimHash(ticket), order_id: order.id, expires_at: new Date(Date.now() + CLAIM_LIFETIME_MS).toISOString() });
  if (error) throw new Error("تعذر بدء تسجيل TikTok");
  return {
    qrUrl: withClientTicket(String(body.scan_qrcode_url), ticket),
    session: encrypt(JSON.stringify({ t: String(body.token), k: ticket, o: String(order.id), e: Date.now() + QR_LIFETIME_MS })),
  };
}

export async function checkOrderTikTokQr(code: string, session: string): Promise<OrderQrCheck> {
  const { order, eligible, db } = await ownedRechargeOrder(code);
  let s: { t: string; k: string; o: string; e: number };
  try { s = JSON.parse(decrypt(session)); } catch { return { status: "failed", message: "كود الدخول غير صالح؛ اطلب كود جديد" }; }
  if (s.o !== String(order.id)) return { status: "failed", message: "كود الدخول غير صالح؛ اطلب كود جديد" };
  if (!(s.e > Date.now())) return { status: "expired" };
  const { clientKey, clientSecret } = orderTikTokCredentials();
  let json: any;
  try {
    const res = await fetch(API + "/v2/oauth/check_qrcode/", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({ client_key: clientKey, client_secret: clientSecret, token: s.t }),
    });
    json = await res.json();
  } catch { return { status: "wait" }; }
  const reply = json?.data ?? json;
  const step = qrStep(reply, s.k);
  if (step === "wait" || step === "scanned" || step === "expired") return { status: step };
  if (step === "failed") {
    console.error("TikTok order check_qrcode failed:", clean(reply?.error ?? reply?.status), clean(json?.log_id, 50));
    return { status: "failed", message: "تعذر إكمال التسجيل من TikTok؛ اطلب كود جديد" };
  }
  const parsed = parseQrRedirect(reply ?? {});
  if (!parsed) {
    // Field names only: values carry the authorization code.
    console.error("TikTok order check_qrcode confirmed without a readable code; fields:", Object.keys(reply ?? {}).join(",").slice(0, 200));
    return { status: "failed", message: "TikTok لم يرجع موافقة صالحة؛ اطلب كود جديد" };
  }
  if (!eligible) return { status: "failed", message: "الطلب لم يعد متاحًا لتسجيل TikTok" };
  // One confirmation saves one account: the claim is taken before the code is exchanged.
  const stateHash = claimHash(s.k);
  const now = new Date().toISOString();
  const { data: claimed, error: claimError } = await db.from("tiktok_order_oauth_states").update({ used_at: now }).eq("state_hash", stateHash).eq("order_id", order.id).is("used_at", null).gt("expires_at", now).select("order_id").maybeSingle();
  if (claimError || !claimed) return { status: "failed", message: "كود الدخول ده اتستخدم أو انتهى؛ اطلب كود جديد" };
  try {
    const { linkTikTokByCode } = await import("./link.server");
    const linked = await linkTikTokByCode({ code: parsed.code, redirectUris: qrRedirectOrder(orderTikTokRedirect(), parsed.redirectBase), clientKey, clientSecret, userId: null });
    const { error: saveError } = await db.rpc("tiktok_finish_order_link", { p_state_hash: stateHash, p_account_id: linked.accountId });
    if (saveError) throw new Error("order_save_failed:" + clean(saveError.code, 20));
    return { status: "linked", name: linked.displayName };
  } catch (error: any) {
    const stage = String(error?.message ?? "unknown").replace(/[^a-zA-Z0-9_ .:|-]/g, "").slice(0, 160);
    console.error("TikTok order QR link failed:", stage);
    return { status: "failed", message: "تعذر حفظ حساب TikTok على الطلب (" + stage.split(":")[0] + ")؛ اطلب كود جديد أو تواصل مع الإدارة" };
  }
}
