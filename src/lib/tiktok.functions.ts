import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Role = "admin" | "employee";
async function roleOf(supabase: any, userId: string): Promise<Role> {
  const { data, error } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (error) throw new Error("تعذر التحقق من الصلاحيات");
  const roles = (data ?? []).map((r: any) => r.role);
  if (roles.includes("admin")) return "admin";
  if (roles.includes("employee")) return "employee";
  throw new Error("غير مصرح");
}
async function db() { return (await import("@/integrations/supabase/client.server")).supabaseAdmin as any; }
const REDIRECT = () => process.env.TIKTOK_REDIRECT_URI || "https://mag-pro1.com/api/public/tiktok-oauth/callback";
const API = "https://open.tiktokapis.com";
function tiktokCredentials() {
  const sandbox = process.env.TIKTOK_ENV === "sandbox";
  // Sandbox deployments may store the Sandbox credentials under the legacy
  // TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET names configured in Fly secrets.
  const clientKey = sandbox
    ? (process.env.TIKTOK_SANDBOX_CLIENT_KEY || process.env.TIKTOK_CLIENT_KEY)
    : process.env.TIKTOK_CLIENT_KEY;
  const clientSecret = sandbox
    ? (process.env.TIKTOK_SANDBOX_CLIENT_SECRET || process.env.TIKTOK_CLIENT_SECRET)
    : process.env.TIKTOK_CLIENT_SECRET;
  if (!clientKey || !clientSecret) throw new Error(sandbox
    ? "أكمل مفاتيح TikTok Sandbox على الخادم أولاً"
    : "أكمل مفاتيح TikTok Production على الخادم أولاً");
  return { clientKey, clientSecret };
}

export const tiktokMe = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  if (await roleOf(context.supabase, context.userId) !== "admin") throw new Error("هذا القسم للأدمن فقط");
  return { role: "admin" as const };
});

export const startTikTokLink = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  if (await roleOf(context.supabase, context.userId) !== "admin") throw new Error("الربط للأدمن فقط");
  const { clientKey } = tiktokCredentials();
  if (!process.env.TIKTOK_TOKEN_ENCRYPTION_KEY) throw new Error("أكمل إعداد مفتاح تشفير TikTok على الخادم أولاً");
  const { randomToken, hash } = await import("@/lib/tiktok/crypto.server");
  const { setCookie } = await import("@tanstack/react-start/server");
  const state = randomToken();
  const nonce = randomToken();
  const admin = await db();
  await admin.from("tiktok_oauth_states").delete().lt("expires_at", new Date().toISOString());
  const { error } = await admin.from("tiktok_oauth_states").insert({ state_hash: hash(state + ":" + nonce), user_id: context.userId, expires_at: new Date(Date.now() + 10 * 60_000).toISOString() });
  if (error) throw new Error("تعذر بدء الربط");
  setCookie("mgpro_tiktok_oauth", nonce, { httpOnly: true, secure: true, sameSite: "lax", path: "/api/public/tiktok-oauth", maxAge: 600 });
  const url = new URL("https://www.tiktok.com/v2/auth/authorize/");
  url.search = new URLSearchParams({ client_key: clientKey, response_type: "code", scope: "user.info.basic,user.info.profile,user.info.stats,video.list", redirect_uri: REDIRECT(), state }).toString();
  return { url: url.toString() };
});

const SCOPES = "user.info.basic,user.info.profile,user.info.stats,video.list";

// QR linking: the client scans with the TikTok app on their own phone, so nothing
// opens outside the site and several clients can link at once. The QR session is
// an encrypted blob bound to the admin, so no server state is needed per QR.
export const startTikTokQr = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  if (await roleOf(context.supabase, context.userId) !== "admin") throw new Error("الربط للأدمن فقط");
  const { clientKey } = tiktokCredentials();
  if (!process.env.TIKTOK_TOKEN_ENCRYPTION_KEY) throw new Error("أكمل إعداد مفتاح تشفير TikTok على الخادم أولاً");
  const { randomToken, encrypt } = await import("@/lib/tiktok/crypto.server");
  const { withClientTicket } = await import("@/lib/tiktok/qr-rules");
  const ticket = randomToken(24);
  let json: any;
  try {
    const res = await fetch(API + "/v2/oauth/get_qrcode/", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(15_000),
      body: new URLSearchParams({ client_key: clientKey, scope: SCOPES, state: randomToken(16) }),
    });
    json = await res.json();
  } catch { throw new Error("تعذر الوصول إلى TikTok؛ حاول مرة أخرى"); }
  const body = json?.data ?? json;
  if (!body?.scan_qrcode_url || !body?.token) {
    console.error("TikTok get_qrcode rejected:", String(json?.error ?? "").slice(0, 60), String(json?.log_id ?? "").slice(0, 50), String(json?.error_description ?? "").slice(0, 180));
    throw new Error("TikTok رفض إنشاء كود الربط" + (typeof json?.error === "string" ? " (" + json.error.replace(/[^a-zA-Z0-9_.-]/g, "").slice(0, 40) + ")" : ""));
  }
  const expiresAt = Date.now() + 10 * 60_000;
  return {
    qrUrl: withClientTicket(String(body.scan_qrcode_url), ticket),
    session: encrypt(JSON.stringify({ t: String(body.token), k: ticket, u: context.userId, e: expiresAt })),
  };
});

export const checkTikTokQr = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ session: z.string().min(10).max(4000) }).parse(i))
  .handler(async ({ data, context }): Promise<{ status: "wait" | "scanned" | "expired" | "linked" | "failed"; name?: string; message?: string }> => {
    if (await roleOf(context.supabase, context.userId) !== "admin") throw new Error("الربط للأدمن فقط");
    const { decrypt } = await import("@/lib/tiktok/crypto.server");
    const { qrStep, parseQrRedirect } = await import("@/lib/tiktok/qr-rules");
    let s: { t: string; k: string; u: string; e: number };
    try { s = JSON.parse(decrypt(data.session)); } catch { return { status: "failed", message: "كود الربط غير صالح" }; }
    if (s.u !== context.userId) return { status: "failed", message: "كود الربط غير صالح" };
    if (!(s.e > Date.now())) return { status: "expired" };
    const { clientKey, clientSecret } = tiktokCredentials();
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
      console.error("TikTok check_qrcode failed:", String(reply?.error ?? reply?.status ?? "").slice(0, 60), String(json?.log_id ?? "").slice(0, 50));
      return { status: "failed", message: "تعذر إكمال الربط من TikTok" };
    }
    const parsed = parseQrRedirect(reply ?? {});
    if (!parsed) {
      // Field names only: values carry the authorization code.
      console.error("TikTok check_qrcode confirmed without a readable code; fields:", Object.keys(reply ?? {}).join(",").slice(0, 200));
      return { status: "failed", message: "TikTok لم يرجع كود الموافقة" };
    }
    try {
    // The address TikTok bound to a QR code is undocumented and a wrong guess burns the
    // code, so the order starts with the one a previous attempt has not already ruled out.
    const configured = REDIRECT();
    const differs = !!parsed.redirectBase && parsed.redirectBase !== configured;
    const redirectUris: (string | null)[] = differs ? [configured, null, parsed.redirectBase] : [null, configured];
    const note = "[" + Object.keys(reply ?? {}).sort().join(",").slice(0, 80) + ";base=" + (parsed.redirectBase ? (differs ? parsed.redirectBase.slice(0, 90) : "same") : "none") + "]";
      const { linkTikTokByCode } = await import("@/lib/tiktok/link.server");
      const linked = await linkTikTokByCode({ code: parsed.code, redirectUris, note, clientKey, clientSecret, userId: context.userId });
      return { status: "linked", name: linked.displayName };
    } catch (error: any) {
      const stage = String(error?.message ?? "unknown").replace(/[^a-zA-Z0-9_ .:\/|,;=[\]-]/g, "").slice(0, 420);
      console.error("TikTok QR link failed:", stage);
      return { status: "failed", message: "فشل ربط TikTok في المرحلة: " + stage };
    }
  });

async function tokenFor(account: any, secret: any, admin: any) {
  const { decrypt, encrypt } = await import("@/lib/tiktok/crypto.server");
  if (Date.parse(secret.access_expires_at) > Date.now() + 60_000) return decrypt(secret.access_token_ciphertext);
  if (secret.refresh_expires_at && Date.parse(secret.refresh_expires_at) <= Date.now()) throw new Error("انتهت صلاحية ربط TikTok؛ أعد الربط");
  const { clientKey, clientSecret } = tiktokCredentials();
  const form = new URLSearchParams({ client_key: clientKey, client_secret: clientSecret, grant_type: "refresh_token", refresh_token: decrypt(secret.refresh_token_ciphertext) });
  const response = await fetch(API + "/v2/oauth/token/", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form });
  const json: any = await response.json();
  // OAuth v2 success fields are top-level; errors use a string "error".
  const t = json?.data ?? json;
  const oauthError = typeof json?.error === "string" ? json.error : json?.error?.code;
  if (!response.ok || (oauthError && oauthError !== "ok") || !t?.access_token) {
    console.error("TikTok refresh rejected:", String(oauthError ?? response.status), String(json?.log_id ?? "").slice(0, 50), String(json?.error_description ?? "").slice(0, 180));
    throw new Error("تعذر تجديد صلاحية TikTok");
  }
  const patch: any = { access_token_ciphertext: encrypt(t.access_token), access_expires_at: new Date(Date.now() + t.expires_in * 1000).toISOString(), updated_at: new Date().toISOString() };
  if (t.refresh_token) patch.refresh_token_ciphertext = encrypt(t.refresh_token);
  if (t.refresh_expires_in) patch.refresh_expires_at = new Date(Date.now() + t.refresh_expires_in * 1000).toISOString();
  const { error } = await admin.from("tiktok_account_secrets").update(patch).eq("account_id", account.id);
  if (error) throw new Error("تعذر حفظ تجديد صلاحية TikTok");
  return t.access_token;
}

export const listTikTokAccounts = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const role = await roleOf(context.supabase, context.userId);
  if (role !== "admin" && role !== "employee") throw new Error("هذا القسم للأدمن والموظفين فقط");
  const admin = await db();
  const { data, error } = await admin.from("tiktok_accounts").select("id,open_id,display_name,avatar_url,profile_url,bio_description,scope,linked_at").order("linked_at", { ascending: false });
  if (error) throw new Error("تعذر تحميل حسابات TikTok");
  return data ?? [];
});

export const getTikTokAccountData = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const role = await roleOf(context.supabase, context.userId);
    if (role !== "admin" && role !== "employee") throw new Error("عرض بيانات TikTok متاح للأدمن والموظفين فقط");
    const admin = await db();
    const { data: account } = await admin.from("tiktok_accounts").select("*").eq("id", data.id).maybeSingle();
    const { data: secret } = await admin.from("tiktok_account_secrets").select("*").eq("account_id", data.id).maybeSingle();
    if (!account || !secret) throw new Error("الحساب غير موجود");
    const access = await tokenFor(account, secret, admin);
    const headers = { Authorization: "Bearer " + access };
    const granted = new Set(String(account.scope ?? "").split(/[\s,]+/).filter(Boolean));
    const fields = ["open_id", "avatar_url", "display_name"];
    if (granted.has("user.info.profile")) fields.push("profile_deep_link", "bio_description", "is_verified");
    if (granted.has("user.info.stats")) fields.push("follower_count", "following_count", "likes_count", "video_count");
    const profileRes = await fetch(API + "/v2/user/info/?fields=" + fields.join(","), { headers });
    const profile: any = await profileRes.json();
    if (!profileRes.ok || profile.error?.code !== "ok") throw new Error("تعذر تحميل ملف TikTok الشخصي");
    let videos: any[] = [];
    if (granted.has("video.list")) {
      const videosRes = await fetch(API + "/v2/video/list/?fields=id,title,video_description,duration,cover_image_url,embed_link,share_url,view_count,like_count,comment_count,share_count,create_time", { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ max_count: 20 }) });
      const videosJson: any = await videosRes.json();
      if (videosRes.ok && videosJson.error?.code === "ok") videos = videosJson.data?.videos ?? [];
    }
    const u = profile.data.user;
    const accountPatch: Record<string, unknown> = { display_name: u.display_name, avatar_url: u.avatar_url, updated_at: new Date().toISOString() };
    if (granted.has("user.info.profile")) {
      accountPatch.profile_url = u.profile_deep_link ?? null;
      accountPatch.bio_description = u.bio_description ?? null;
    }
    const { error: accountUpdateError } = await admin.from("tiktok_accounts").update(accountPatch).eq("id", data.id);
    if (accountUpdateError) throw new Error("تعذر حفظ بيانات حساب TikTok");
    return { profile: u, videos, videosPermissionAvailable: granted.has("video.list") };
  });

export const unlinkTikTokAccount = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    if (await roleOf(context.supabase, context.userId) !== "admin") throw new Error("فصل الحساب للأدمن فقط");
    const admin = await db();
    const { error } = await admin.from("tiktok_accounts").delete().eq("id", data.id);
    if (error) throw new Error("تعذر فصل الحساب");
    return { ok: true };
  });
