import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { approvalSchema, browserCodeSchema } from "./tiktok/browser-rules";
export const getTikTokBrowserSession = createServerFn({ method: "GET" }).inputValidator((i) => browserCodeSchema.parse(i)).handler(async ({ data }) => {
  const { customerBrowserSession } = await import("./tiktok/browser.server");
  return customerBrowserSession(data.order_code);
});
export const startTikTokBrowserSession = createServerFn({ method: "POST" }).inputValidator((i) => browserCodeSchema.parse(i)).handler(async ({ data }) => {
  const { customerBrowserSession } = await import("./tiktok/browser.server");
  return customerBrowserSession(data.order_code, true);
});
export const getStaffTikTokBrowserSessions = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).inputValidator((i) => z.object({ ids: z.array(z.string().uuid()).max(1000) }).parse(i)).handler(async ({ context, data }) => {
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
  const { browserEnabled, browserColumns } = await import("./tiktok/browser.server");
  const { browserSessionView } = await import("./tiktok/browser-rules");
  const { data: roles, error: roleError } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId);
  if (roleError || !(roles ?? []).some((r) => r.role === "admin" || r.role === "employee")) throw new Error("غير مصرح");
  if (!browserEnabled()) return { enabled: false, paymentEnabled: false, sessions: [] as { order_id: string; session: ReturnType<typeof browserSessionView> }[] };
  if (!data.ids.length) return { enabled: true, paymentEnabled: process.env["TIKTOK_PAYMENT_ENABLED"] === "true", sessions: [] };
  const { data: visible, error: visibilityError } = await context.supabase.from("orders").select("id").in("id", data.ids);
  if (visibilityError) throw new Error("تعذر التحقق من صلاحيات الطلبات");
  if (!visible?.length) return { enabled: true, paymentEnabled: process.env["TIKTOK_PAYMENT_ENABLED"] === "true", sessions: [] };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const db: any = supabaseAdmin;
  // One bounded batch for all visible orders; staff never fetch or receive QR images.
  const { data: rows, error } = await db.from("tiktok_browser_sessions").select("order_id," + browserColumns.replace("qr_image,", "")).in("order_id", visible.map((o) => o.id));
  if (error) throw new Error("تعذر تحميل جلسات الشحن");
  return { enabled: true, paymentEnabled: process.env["TIKTOK_PAYMENT_ENABLED"] === "true", sessions: (rows ?? []).map((r: any) => ({ order_id: r.order_id, session: browserSessionView({ ...r, qr_image: null }) })) };
});
export const approveTikTokBrowserCharge = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator((i) => approvalSchema.parse(i)).handler(async ({ context, data }) => {
  const { staffBrowserOrder, browserEnabled } = await import("./tiktok/browser.server");
  const { db } = await staffBrowserOrder(context, data.order_id);
  if (!browserEnabled()) throw new Error("خدمة QR الموحدة غير مفعلة");
  if (process.env["TIKTOK_PAYMENT_ENABLED"] !== "true") throw new Error("تنفيذ الشحن متوقف حاليًا؛ فحص الحساب والرصيد متاح، لكن الخصم لم يُفعّل بعد");
  const { error } = await db.rpc("tiktok_browser_approve", { p_order: data.order_id, p_generation: data.generation, p_user: context.userId, p_coins: data.coins, p_max: data.max_minor, p_currency: data.currency, p_username: data.username });
  if (error) throw new Error("الموافقة لم تتم؛ راجع استلام الطلب وصلاحية الجلسة وبيانات الحساب");
  return { ok: true };
});
