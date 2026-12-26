import { encrypt } from "./crypto.server";

const API = "https://open.tiktokapis.com";
const clean = (v: unknown, n = 60) => String(v ?? "").replace(/[^a-zA-Z0-9_.-]/g, "").slice(0, n);

/** Exchange an authorization code and store the linked account + encrypted tokens. */
export async function linkTikTokByCode(input: { code: string; redirectUris: (string | null)[]; note?: string; clientKey: string; clientSecret: string; userId: string | null }) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const admin: any = supabaseAdmin;
  const now = new Date().toISOString();
  // The QR flow does not say which redirect_uri TikTok bound to the code, and a
  // malformed-request rejection leaves the code unused, so each candidate is tried.
  let token: any = null;
  const trail: string[] = [];
  for (const redirectUri of input.redirectUris) {
    const form = new URLSearchParams({ client_key: input.clientKey, client_secret: input.clientSecret, code: input.code, grant_type: "authorization_code" });
    if (redirectUri) form.set("redirect_uri", redirectUri);
    const tokenRes = await fetch(API + "/v2/oauth/token/", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: AbortSignal.timeout(15_000), body: form,
    });
    const tokenJson: any = await tokenRes.json().catch(() => ({}));
    const t = tokenJson?.data ?? tokenJson;
    const oauthError = typeof tokenJson?.error === "string" ? tokenJson.error : tokenJson?.error?.code;
    if (tokenRes.ok && (!oauthError || oauthError === "ok") && t?.access_token && t?.refresh_token && t?.open_id) { token = t; break; }
    const description = String(tokenJson?.error_description ?? "").replace(/[^a-zA-Z0-9_ .-]/g, "").slice(0, 90);
    console.error("TikTok QR token exchange rejected:", clean(oauthError ?? tokenRes.status), clean(tokenJson?.log_id, 50), redirectUri ? "with redirect" : "no redirect", description);
    trail.push((redirectUri ? "uri" : "none") + ":" + clean(oauthError ?? tokenRes.status) + (description ? " " + description : ""));
    if (oauthError !== "invalid_request") break;
  }
  if (!token) throw new Error("token_exchange_failed:" + (input.note ? input.note + " " : "") + trail.join(" | "));
  const profileRes = await fetch(API + "/v2/user/info/?fields=open_id,avatar_url,display_name", {
    headers: { Authorization: "Bearer " + token.access_token }, signal: AbortSignal.timeout(15_000),
  });
  const profileJson: any = await profileRes.json();
  const u = profileJson?.data?.user;
  if (!profileRes.ok || profileJson.error?.code !== "ok" || !u?.open_id) throw new Error("profile_fetch_failed:" + clean(profileJson?.error?.code ?? profileRes.status));
  const accountPatch = {
    open_id: u.open_id, display_name: u.display_name || "TikTok User", avatar_url: u.avatar_url ?? null,
    scope: token.scope ?? "", ...(input.userId ? { linked_by: input.userId } : {}), updated_at: now,
  };
  // A guest relinking an existing account must not clear its original admin owner.
  const { data: existing, error: existingError } = await admin.from("tiktok_accounts").select("id").eq("open_id", u.open_id).maybeSingle();
  if (existingError) throw new Error("account_lookup_failed");
  const accountWrite = existing
    ? admin.from("tiktok_accounts").update(accountPatch).eq("id", existing.id)
    : admin.from("tiktok_accounts").insert(accountPatch);
  const { data: account, error: upErr } = await accountWrite.select("id").single();
  if (upErr || !account) throw new Error("account_save_failed:" + clean(upErr?.code ?? "unknown", 40));
  const { error: secretErr } = await admin.from("tiktok_account_secrets").upsert({
    account_id: account.id, access_token_ciphertext: encrypt(token.access_token), refresh_token_ciphertext: encrypt(token.refresh_token),
    access_expires_at: new Date(Date.now() + token.expires_in * 1000).toISOString(),
    refresh_expires_at: new Date(Date.now() + token.refresh_expires_in * 1000).toISOString(), updated_at: now,
  }, { onConflict: "account_id" });
  if (secretErr) throw new Error("secret_save_failed:" + clean(secretErr.code ?? "unknown", 40));
  return { displayName: String(u.display_name || "TikTok User"), accountId: String(account.id) };
}
