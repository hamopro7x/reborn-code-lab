import { browserSessionView, type BrowserSession } from "./browser-rules";
import { ownedRechargeOrder } from "./order.server";
export function browserEnabled() { return process.env["TIKTOK_BROWSER_ENABLED"] === "true" && (process.env["TIKTOK_WORKER_TOKEN"]?.length ?? 0) >= 32; }
export const browserColumns = "id,generation,status,qr_image,username,balance,coins,currency,max_minor,expires_at,receipt,lease_until,approved_at";
export async function customerBrowserSession(code: string, start = false) {
  const { order, eligible, db } = await ownedRechargeOrder(code);
  if (!browserEnabled()) return { enabled: false, eligible, session: null as BrowserSession | null };
  if (start) {
    if (!eligible) throw new Error("تسجيل TikTok متاح بعد رفع إثبات الدفع فقط");
    const capacity = Math.min(4, Math.max(1, Math.floor(Number(process.env["TIKTOK_BROWSER_CONCURRENCY"] ?? 2) || 2)));
    const { error } = await db.rpc("tiktok_browser_start", { p_order: order.id, p_capacity: capacity });
    if (error) throw new Error(error.message === "capacity" ? "كل جلسات الشحن مشغولة حاليًا؛ حاول كمان شوية من نفس الطلب" : "تعذر بدء جلسة الشحن؛ تواصل مع الإدارة");
  }
  const { data, error } = await db.from("tiktok_browser_sessions").select(browserColumns).eq("order_id", order.id).maybeSingle();
  if (error) throw new Error("خدمة جلسات الشحن غير جاهزة حاليًا؛ تواصل مع الإدارة");
  const session = data ? browserSessionView(data) : null;
  if (session && !eligible) session.qr_image = null;
  return { enabled: true, eligible, session };
}
export async function staffBrowserOrder(context: { supabase: any; userId: string }, orderId: string) {
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
  const { data: roles, error } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId);
  if (error || !(roles ?? []).some((r: any) => ["admin", "employee"].includes(r.role))) throw new Error("غير مصرح");
  const { data: order, error: oe } = await context.supabase.from("orders").select("id,status,payment_screenshot").eq("id", orderId).maybeSingle();
  if (oe || !order) throw new Error("غير مصرح بالوصول للطلب");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return { db: supabaseAdmin as any, order };
}
