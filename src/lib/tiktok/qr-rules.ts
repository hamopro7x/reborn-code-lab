// Pure rules for TikTok Login Kit QR authorization (no secrets, client-safe).

/** Put our ticket into the scan URL TikTok returned (it ships a placeholder). */
export function withClientTicket(scanUrl: string, ticket: string): string {
  const value = encodeURIComponent(ticket);
  if (/[?&]client_ticket=/.test(scanUrl)) return scanUrl.replace(/([?&]client_ticket=)[^&#]*/, "$1" + value);
  return scanUrl + (scanUrl.includes("?") ? "&" : "?") + "client_ticket=" + value;
}

/** Read the authorization code TikTok appends to the confirmed redirect_uri. */
export function parseQrRedirect(redirectUri: string): { code: string; redirectBase: string | null } | null {
  const raw = String(redirectUri ?? "");
  const match = /[?&]code=([^&#]+)/.exec(raw);
  if (!match?.[1]) return null;
  let code = match[1];
  try { code = decodeURIComponent(code); } catch { /* keep raw */ }
  if (!code || code.length > 2000) return null;
  const base = raw.split(/[?#]/)[0] ?? "";
  return { code, redirectBase: /^https:\/\/[^\s]+$/.test(base) ? base : null };
}

export type QrStep = "wait" | "scanned" | "expired" | "confirmed" | "failed";

/** Map a check_qrcode reply to the next step; a confirmed reply with a foreign ticket is rejected. */
export function qrStep(reply: { status?: unknown; client_ticket?: unknown; error?: unknown }, ticket: string): QrStep {
  if (typeof reply?.error === "string" && reply.error && reply.error !== "ok") return "failed";
  const status = String(reply?.status ?? "");
  if (status === "new") return "wait";
  if (status === "expired") return "expired";
  if (status !== "scanned" && status !== "confirmed") return "failed";
  if (String(reply?.client_ticket ?? "") !== ticket) return "failed";
  return status;
}
