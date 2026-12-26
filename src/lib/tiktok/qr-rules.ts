// Pure rules for TikTok Login Kit QR authorization (no secrets, client-safe).

/** Put our ticket into the scan URL TikTok returned (it ships a placeholder). */
export function withClientTicket(scanUrl: string, ticket: string): string {
  const value = encodeURIComponent(ticket);
  if (/[?&]client_ticket=/.test(scanUrl)) return scanUrl.replace(/([?&]client_ticket=)[^&#]*/, "$1" + value);
  return scanUrl + (scanUrl.includes("?") ? "&" : "?") + "client_ticket=" + value;
}

function fromUrl(raw: string): { code: string; redirectBase: string | null } | null {
  const match = /[?&#]code=([^&#]+)/.exec(raw);
  if (!match?.[1]) return null;
  let code = match[1];
  try { code = decodeURIComponent(code); } catch { /* keep raw */ }
  if (!code || code.length > 2000) return null;
  const base = raw.split(/[?#]/)[0] ?? "";
  return { code, redirectBase: /^https:\/\/[^\s]+$/.test(base) ? base : null };
}

/**
 * Read the authorization code from a confirmed check_qrcode reply. TikTok documents
 * it both as a `redirect_uri` with `?code=` and as a `code` field, and the URL may
 * arrive percent-encoded, so every shape is accepted.
 */
export function parseQrRedirect(reply: { redirect_uri?: unknown; code?: unknown } | string): { code: string; redirectBase: string | null } | null {
  const fields = typeof reply === "string" ? [reply] : [reply?.redirect_uri, reply?.code];
  for (const field of fields) {
    if (typeof field !== "string" || !field) continue;
    const direct = fromUrl(field);
    if (direct) return direct;
    try { const decoded = fromUrl(decodeURIComponent(field)); if (decoded) return decoded; } catch { /* not encoded */ }
  }
  const bare = typeof reply === "string" ? "" : reply?.code;
  if (typeof bare === "string" && bare && bare.length <= 2000 && !/[\s?&=]/.test(bare) && !/^https?:/i.test(bare)) {
    let code = bare;
    try { code = decodeURIComponent(bare); } catch { /* keep raw */ }
    return { code, redirectBase: null };
  }
  return null;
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

/**
 * Order in which redirect addresses are offered when exchanging a QR code. TikTok does
 * not say which address it bound to the code and a wrong first guess burns the code,
 * so a reply naming a different address puts the registered one first.
 */
export function qrRedirectOrder(configured: string, redirectBase: string | null): (string | null)[] {
  return redirectBase && redirectBase !== configured ? [configured, null, redirectBase] : [null, configured];
}
