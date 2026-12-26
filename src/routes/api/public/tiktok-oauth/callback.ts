import { createFileRoute } from "@tanstack/react-router";

function resultPage(ok: boolean, message: string) {
  const safe = message.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const payload = JSON.stringify({ type: "mgpro-tiktok-oauth", ok, message }).replace(/</g, "\\u003c");
  return new Response(`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>MG Pro</title><body style="font-family:sans-serif;background:#0b0b0b;color:#eee;text-align:center;padding:40px"><p>${safe}</p><script>try{if(window.opener)window.opener.postMessage(${payload},location.origin)}catch(e){}setTimeout(()=>location.replace("/admin?panel=tiktok"),1400)</script></body></html>`, {
    status: ok ? 200 : 400,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "Set-Cookie": "mgpro_tiktok_oauth=; Path=/api/public/tiktok-oauth; Max-Age=0; HttpOnly; Secure; SameSite=Lax" },
  });
}
const redirectUri = () => process.env.TIKTOK_REDIRECT_URI || "https://mag-pro1.com/api/public/tiktok-oauth/callback";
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
  if (!clientKey || !clientSecret) throw new Error(sandbox ? "missing_sandbox_credentials" : "missing_production_credentials");
  return { clientKey, clientSecret };
}
export const Route = createFileRoute("/api/public/tiktok-oauth/callback")({
  server: { handlers: { GET: async ({ request }) => {
    const url = new URL(request.url);
    const state = url.searchParams.get("state") ?? "";
    const code = url.searchParams.get("code") ?? "";
    if (state.startsWith("order.")) {
      const { finishOrderTikTok } = await import("@/lib/tiktok/order.server");
      return finishOrderTikTok(request);
    }
    if (url.searchParams.get("error")) return resultPage(false, "تم إلغاء ربط TikTok");
    if (!state || !code || state.length > 300 || code.length > 2000) return resultPage(false, "طلب ربط غير صالح");
    const cookie = (request.headers.get("cookie") ?? "").split(/;\s*/).find(v => v.startsWith("mgpro_tiktok_oauth="));
    const nonce = cookie?.slice("mgpro_tiktok_oauth=".length) ?? "";
    if (!nonce) return resultPage(false, "ابدأ الربط من لوحة MG Pro في نفس المتصفح");
    try {
      const [{ hash, encrypt }, { supabaseAdmin }] = await Promise.all([
        import("@/lib/tiktok/crypto.server"), import("@/integrations/supabase/client.server"),
      ]);
      const admin: any = supabaseAdmin;
      const stateHash = hash(state + ":" + nonce);
      const now = new Date().toISOString();
      const { data: st } = await admin.from("tiktok_oauth_states").update({ used_at: now })
        .eq("state_hash", stateHash).is("used_at", null).gt("expires_at", now).select("user_id").maybeSingle();
      if (!st) return resultPage(false, "انتهت صلاحية طلب الربط؛ ابدأ من جديد");
      const { data: roles } = await admin.from("user_roles").select("role").eq("user_id", st.user_id);
      if (!(roles ?? []).some((r: any) => r.role === "admin")) return resultPage(false, "غير مصرح بإكمال الربط");
      const { clientKey, clientSecret } = tiktokCredentials();
      const tokenRes = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_key: clientKey, client_secret: clientSecret, code, grant_type: "authorization_code", redirect_uri: redirectUri() }),
      });
      const tokenJson: any = await tokenRes.json();
      // TikTok OAuth v2 returns token fields at the top level and errors as
      // { error, error_description, log_id }; older wrappers may nest data.
      const token = tokenJson?.data ?? tokenJson;
      const oauthError = typeof tokenJson?.error === "string"
        ? tokenJson.error
        : tokenJson?.error?.code;
      if (!tokenRes.ok || (oauthError && oauthError !== "ok") ||
          !token?.access_token || !token?.refresh_token || !token?.open_id) {
        const apiCode = String(oauthError ?? tokenJson?.error_code ?? tokenRes.status).replace(/[^a-zA-Z0-9_.-]/g, "").slice(0, 60);
        const logId = String(tokenJson?.log_id ?? "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 50);
        console.error("TikTok OAuth token exchange rejected:", apiCode, logId, String(tokenJson?.error_description ?? "").slice(0, 180));
        throw new Error("token_exchange_failed:" + apiCode);
      }
      const profileRes = await fetch("https://open.tiktokapis.com/v2/user/info/?fields=open_id,avatar_url,display_name", {
        headers: { Authorization: "Bearer " + token.access_token },
      });
      const profileJson: any = await profileRes.json();
      if (!profileRes.ok || profileJson.error?.code !== "ok" || !profileJson.data?.user?.open_id) {
        const apiCode = String(profileJson.error?.code ?? profileRes.status).replace(/[^a-zA-Z0-9_.-]/g, "").slice(0, 60);
        throw new Error("profile_fetch_failed:" + apiCode);
      }
      const u = profileJson.data.user;
      const { data: account, error: upErr } = await admin.from("tiktok_accounts").upsert({
        open_id: u.open_id, display_name: u.display_name || "TikTok User", avatar_url: u.avatar_url ?? null,
        profile_url: u.profile_deep_link ?? null, bio_description: u.bio_description ?? null,
        scope: token.scope ?? "", linked_by: st.user_id, updated_at: now,
      }, { onConflict: "open_id" }).select("id").single();
      if (upErr || !account) {
        console.error("TikTok account save error:", upErr?.code ?? "no_account", upErr?.message ?? "");
        throw new Error("account_save_failed:" + String(upErr?.code ?? "unknown").replace(/[^a-zA-Z0-9_.-]/g, "").slice(0, 40));
      }
      const { error: secretErr } = await admin.from("tiktok_account_secrets").upsert({
        account_id: account.id, access_token_ciphertext: encrypt(token.access_token), refresh_token_ciphertext: encrypt(token.refresh_token),
        access_expires_at: new Date(Date.now() + token.expires_in * 1000).toISOString(),
        refresh_expires_at: new Date(Date.now() + token.refresh_expires_in * 1000).toISOString(), updated_at: now,
      }, { onConflict: "account_id" });
      if (secretErr) {
        console.error("TikTok secret save error:", secretErr.code ?? "unknown", secretErr.message ?? "");
        throw new Error("secret_save_failed:" + String(secretErr.code ?? "unknown").replace(/[^a-zA-Z0-9_.-]/g, "").slice(0, 40));
      }
      return resultPage(true, "تم ربط حساب TikTok بنجاح");
    } catch (error: any) {
      console.error("TikTok OAuth callback failed:", String(error?.message ?? error).slice(0, 100));
      const diagnostic = String(error?.message ?? "unknown").replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 100);
      return resultPage(false, "فشل ربط TikTok في المرحلة: " + diagnostic);
    }
  } } },
});
