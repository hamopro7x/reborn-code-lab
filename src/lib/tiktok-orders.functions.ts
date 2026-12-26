import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const codeSchema = z.object({ order_code: z.string().regex(/^ORD-[0-9A-F]{8,64}$/) });
export const startOrderTikTokLink = createServerFn({ method: "POST" }).inputValidator((i) => codeSchema.parse(i)).handler(async ({ data }) => {
  const { startOrderTikTok } = await import("./tiktok/order.server");
  return startOrderTikTok(data.order_code);
});
export const startOrderTikTokQrCode = createServerFn({ method: "POST" }).inputValidator((i) => codeSchema.parse(i)).handler(async ({ data }) => {
  const { startOrderTikTokQr } = await import("./tiktok/order-qr.server");
  return startOrderTikTokQr(data.order_code);
});
export const checkOrderTikTokQrCode = createServerFn({ method: "POST" })
  .inputValidator((i) => codeSchema.extend({ session: z.string().min(10).max(4000) }).parse(i)).handler(async ({ data }) => {
    const { checkOrderTikTokQr } = await import("./tiktok/order-qr.server");
    return checkOrderTikTokQr(data.order_code, data.session);
  });
export const getOrderTikTokLink = createServerFn({ method: "GET" }).inputValidator((i) => codeSchema.parse(i)).handler(async ({ data }) => {
  const { ownedRechargeOrder } = await import("./tiktok/order.server");
  const { order, isRecharge, eligible, db } = await ownedRechargeOrder(data.order_code);
  if (!isRecharge) return { isRecharge: false, eligible: false, account: null };
  const { data: link, error } = await db.from("tiktok_order_links").select("display_name,account:tiktok_accounts(id,display_name,avatar_url)").eq("order_id", order.id).maybeSingle();
  if (error) throw new Error("تعذر تحميل حساب الشحن؛ حاول مرة أخرى");
  return { isRecharge, eligible, account: link ? (link.account ?? { id: null, display_name: link.display_name || "حساب TikTok تم فصله", avatar_url: null }) : null };
});
export const staffOrderTikTokLinks = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ ids: z.array(z.string().uuid()).max(1000) }).parse(i)).handler(async ({ context, data }) => {
    const { data: roles, error } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId);
    if (error || !(roles ?? []).some((r) => r.role === "admin" || r.role === "employee")) throw new Error("غير مصرح");
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "no-store");
    if (!data.ids.length) return [];
    // Use the caller's existing order visibility, including mandatory-read policies.
    const { data: visible, error: visibilityError } = await context.supabase.from("orders").select("id").in("id", data.ids);
    if (visibilityError) throw new Error("تعذر التحقق من صلاحيات الطلبات");
    if (!visible?.length) return [];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db: any = supabaseAdmin;
    const { data: links, error: linksError } = await db.from("tiktok_order_links").select("order_id,display_name,account:tiktok_accounts(id,display_name,avatar_url)").in("order_id", visible.map((o) => o.id));
    if (linksError) throw new Error("تعذر تحميل حسابات طلبات الشحن");
    return (links ?? []).map((link: any) => ({ ...link, account: link.account ?? { id: null, display_name: link.display_name || "حساب TikTok تم فصله", avatar_url: null } }));
  });
