import { encrypt } from "./crypto.server";

const API = "https://open.tiktokapis.com";
const clean = (v: unknown, n = 60) => String(v ?? "").replace(/[^a-zA-Z0-9_.-]/g, "").slice(0, n);

/** Exchange an authorization code and store the linked account + encrypted tokens. */
export async function linkTikTokByCode(input: { code: string; redirectUri: string; clientKey: string; clientSecret: string; userId: string }) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin: any = supabaseAdmin;
  const now = new Date().toISOString();
  const tokenRes = await fetch(API + "/v2/oauth/token/", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(15_000),
    body: new URLSearchParams({ client_key: input.clientKey, client_secret: input.clientSecret, code: input.code, grant_type: "authorization_code", redirect_uri: input.redirectUri }),
  });
  const tokenJson: any = await tokenRes.json();
  const token = tokenJson?.data ?? tokenJson;
  const oauthError = typeof tokenJson?.error === "string" ? tokenJson.error : tokenJson?.error?.code;
  if (!tokenRes.ok || (oauthError && oauthError !== "ok") || !token?.access_token || !token?.refresh_token || !token?.open_id) {
    console.error("TikTok QR token exchange rejected:", clean(oauthError ?? tokenRes.status), clean(tokenJson?.log_id, 50), String(tokenJson?.error_description ?? "").slice(0, 180));
    throw new Error("token_exchange_failed:" + clean(oauthError ?? tokenRes.status));
  }
  const profileRes = await fetch(API + "/v2/user/info/?fields=open_id,avatar_url,display_name", {
    headers: { Authorization: "Bearer " + token.access_token }, signal: AbortSignal.timeout(15_000),
  });
  const profileJson: any = await profileRes.json();
  const u = profileJson?.data?.user;
  if (!profileRes.ok || profileJson.error?.code !== "ok" || !u?.open_id) throw new Error("profile_fetch_failed:" + clean(profileJson?.error?.code ?? profileRes.status));
  const { data: account, error: upErr } = await admin.from("tiktok_accounts").upsert({
    open_id: u.open_id, display_name: u.display_name || "TikTok User", avatar_url: u.avatar_url ?? null,
    scope: token.scope ?? "", linked_by: input.userId, updated_at: now,
  }, { onConflict: "open_id" }).select("id").single();
  if (upErr || !account) throw new Error("account_save_failed:" + clean(upErr?.code ?? "unknown", 40));
  const { error: secretErr } = await admin.from("tiktok_account_secrets").upsert({
    account_id: account.id, access_token_ciphertext: encrypt(token.access_token), refresh_token_ciphertext: encrypt(token.refresh_token),
    access_expires_at: new Date(Date.now() + token.expires_in * 1000).toISOString(),
    refresh_expires_at: new Date(Date.now() + token.refresh_expires_in * 1000).toISOString(), updated_at: now,
  }, { onConflict: "account_id" });
  if (secretErr) throw new Error("secret_save_failed:" + clean(secretErr.code ?? "unknown", 40));
  return { displayName: String(u.display_name || "TikTok User") };
}
