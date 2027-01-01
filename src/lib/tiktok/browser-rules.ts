import { z } from "zod";
export const browserStatuses = ["queued", "starting", "qr_ready", "authenticated", "approved", "charging", "done", "manual", "expired", "uncertain", "balance_read"] as const;
export type BrowserStatus = typeof browserStatuses[number];
export const browserCodeSchema = z.object({ order_code: z.string().regex(/^ORD-[0-9A-F]{8,64}$/) });
export const approvalSchema = z.object({
  order_id: z.string().uuid(), generation: z.string().uuid(), username: z.string().regex(/^[A-Za-z0-9_.]{1,32}$/),
  coins: z.number().int().min(1).max(1_000_000), max_minor: z.number().int().min(1).max(100_000_000), currency: z.enum(["USD", "EGP", "EUR", "GBP", "SAR", "AED"]),
});
export const reportSchema = z.object({
  action: z.literal("report"), id: z.string().uuid(), generation: z.string().uuid(), claim_token: z.string().uuid(),
  event: z.enum(["qr", "account", "heartbeat", "charge", "done", "manual"]),
  data: z.object({ qr: z.string().max(179999).regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/).optional(), username: z.string().regex(/^[A-Za-z0-9_.]{1,32}$/).optional(), balance: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(), coins: z.number().int().positive().max(1_000_000).optional(), minor: z.number().int().positive().max(100_000_000).optional(), currency: z.string().regex(/^[A-Z]{3}$/).optional(), receipt: z.string().regex(/^[A-Za-z0-9_-]{1,160}$/).optional() }).strict().default({}),
}).strict();
export const workerSchema = z.discriminatedUnion("action", [z.object({ action: z.literal("claim") }).strict(), reportSchema]);
export type BrowserSession = { id: string; generation: string; status: BrowserStatus; qr_image: string | null; username: string | null; balance: number | null; coins: number | null; currency: string | null; max_minor: number | null; expires_at: string; receipt: string | null; can_restart: boolean };
export function browserSessionView(row: BrowserSession & { lease_until?: string | null; approved_at?: string | null }, now = Date.now()): BrowserSession {
  const stale = Date.parse(row.expires_at) <= now || (!!row.lease_until && Date.parse(row.lease_until) <= now);
  const terminal = ["done", "manual", "expired", "uncertain", "balance_read"].includes(row.status);
  const status = stale && !terminal ? row.status === "charging" ? "uncertain" : "expired" : row.status;
  // Deliberately never serialize claim tokens or browser cookies.
  return { id: row.id, generation: row.generation, status, qr_image: status === "qr_ready" ? row.qr_image : null, username: row.username, balance: row.balance, coins: row.coins, currency: row.currency, max_minor: row.max_minor, expires_at: row.expires_at, receipt: row.receipt, can_restart: !row.approved_at && ["expired", "manual", "balance_read"].includes(status) };
}
export const browserStatusText: Record<BrowserStatus, string> = {
  queued: "في انتظار تشغيل جلسة TikTok", starting: "جاري تجهيز كود QR", qr_ready: "امسح الكود من تطبيق TikTok ووافق على الدخول", authenticated: "تم تسجيل الحساب — في انتظار مراجعة الدفع وموافقة الشحن", approved: "تمت الموافقة — جاري تجهيز الشحن", charging: "جاري الدفع — ما تعيدش المحاولة", done: "تم الشحن بإيصال مؤكد من TikTok", manual: "TikTok محتاج تدخل يدوي؛ مفيش إعادة دفع تلقائية", expired: "انتهت جلسة الدخول", uncertain: "نتيجة الدفع غير مؤكدة؛ الإدارة لازم تراجعها قبل أي شحن جديد", balance_read: "تم فحص رصيد TikTok وحفظه بعد مراجعة الأدمن",
};
