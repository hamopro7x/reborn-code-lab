import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const accountIdSchema = z.object({ account_id: z.string().uuid() });
const confirmSchema = z.object({ account_id: z.string().uuid(), generation: z.string().uuid() });

async function requireAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (error || !(data ?? []).some((row: any) => row.role === "admin")) throw new Error("فحص رصيد TikTok متاح للأدمن فقط");
}
async function readSession(accountId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { browserColumns } = await import("@/lib/tiktok/browser.server");
  const { browserSessionView } = await import("@/lib/tiktok/browser-rules");
  const db: any = supabaseAdmin;
  const { data, error } = await db.from("tiktok_browser_sessions").select(browserColumns).eq("account_id", accountId).maybeSingle();
  if (error) throw new Error("تعذر تحميل جلسة فحص الرصيد");
  return data ? browserSessionView(data) : null;
}

export const getTikTokAccountBalanceSession = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => accountIdSchema.parse(input))
  .handler(async ({ context, data }) => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "private, no-store");
    await requireAdmin(context.supabase, context.userId);
    const { browserEnabled } = await import("@/lib/tiktok/browser.server");
    if (!browserEnabled()) throw new Error("خدمة فحص الرصيد غير مفعلة على الخادم");
    return { session: await readSession(data.account_id) };
  });

export const startTikTokAccountBalanceCheck = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => accountIdSchema.parse(input))
  .handler(async ({ context, data }) => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "private, no-store");
    await requireAdmin(context.supabase, context.userId);
    const { browserEnabled } = await import("@/lib/tiktok/browser.server");
    if (!browserEnabled()) throw new Error("خدمة فحص الرصيد غير مفعلة على الخادم");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db: any = supabaseAdmin;
    const capacity = Math.min(4, Math.max(1, Math.floor(Number(process.env.TIKTOK_BROWSER_CONCURRENCY ?? 1) || 1)));
    const { data: id, error } = await db.rpc("tiktok_account_balance_start", { p_account: data.account_id, p_user: context.userId, p_capacity: capacity });
    if (error) {
      if (String(error.message).includes("capacity")) throw new Error("كل جلسات TikTok مشغولة حاليًا؛ حاول بعد قليل");
      throw new Error("تعذر بدء فحص الرصيد؛ تأكد من نشر تحديث قاعدة البيانات");
    }
    const session = await readSession(data.account_id);
    if (!session || session.id !== id) throw new Error("لم يتم إنشاء جلسة فحص الرصيد");
    return { session };
  });

export const confirmTikTokAccountBalance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => confirmSchema.parse(input))
  .handler(async ({ context, data }) => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "private, no-store");
    await requireAdmin(context.supabase, context.userId);
    const { browserEnabled } = await import("@/lib/tiktok/browser.server");
    if (!browserEnabled()) throw new Error("خدمة فحص الرصيد غير مفعلة على الخادم");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db: any = supabaseAdmin;
    const { error } = await db.rpc("tiktok_account_balance_confirm", { p_account: data.account_id, p_generation: data.generation, p_user: context.userId });
    if (error) throw new Error("تعذر حفظ الرصيد؛ الجلسة انتهت أو لم يتم تأكيد الحساب");
    return { ok: true };
  });

export const cancelTikTokAccountBalanceCheck = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => confirmSchema.parse(input))
  .handler(async ({ context, data }) => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "private, no-store");
    await requireAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db: any = supabaseAdmin;
    const { error } = await db.rpc("tiktok_account_balance_cancel", { p_account: data.account_id, p_generation: data.generation, p_user: context.userId });
    if (error) throw new Error("تعذر إلغاء جلسة الفحص؛ ربما انتهت بالفعل");
    return { ok: true };
  });
