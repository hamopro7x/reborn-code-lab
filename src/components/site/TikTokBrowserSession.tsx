import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { getTikTokBrowserSession, startTikTokBrowserSession } from "@/lib/tiktok-browser.functions";
import { browserStatusText } from "@/lib/tiktok/browser-rules";
import { livePoll } from "@/lib/live-poll";

export function TikTokBrowserSession({ orderCode, children }: { orderCode: string; children: React.ReactNode }) {
  const get = useServerFn(getTikTokBrowserSession); const startFn = useServerFn(startTikTokBrowserSession); const qc = useQueryClient();
  const [consent, setConsent] = useState(false); const [now, setNow] = useState(Date.now);
  const queryKey = ["tiktok-browser", orderCode];
  const q = useQuery({ queryKey, queryFn: () => get({ data: { order_code: orderCode } }), refetchInterval: (query) => query.state.data?.enabled ? livePoll(4000)(query) : false, retry: 1 });
  const start = useMutation({ mutationFn: () => startFn({ data: { order_code: orderCode } }), onSuccess: (value) => { qc.setQueryData(queryKey, value); } });
  const s = q.data?.session;
  useEffect(() => { if (!s || ["done", "uncertain", "manual", "expired"].includes(s.status)) return; const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, [s?.id, s?.generation, s?.status]);
  if (q.isPending) return <p className="text-sm mt-4" role="status">جاري تحميل خدمة شحن TikTok...</p>;
  if (q.isError) return <div className="card-surface rounded-2xl p-6 mt-4"><p role="alert">تعذر تحميل خدمة الشحن</p><Button variant="outline" onClick={() => q.refetch()}>إعادة المحاولة</Button></div>;
  if (!q.data?.enabled) return <>{children}</>;
  const remaining = s ? Math.max(0, Math.ceil((Date.parse(s.expires_at) - now) / 1000)) : 0;
  const canStart = q.data.eligible && (!s || s.can_restart);
  return <section aria-label="جلسة شحن TikTok" dir="rtl" className="card-surface rounded-2xl p-6 mt-4 space-y-4">
    <h2 className="text-lg font-bold">تسجيل TikTok وشحن العملات</h2>
    <p className="text-sm text-muted-foreground">سجّل حسابك بكود QR من غير ما تسيب صفحة الطلب. الشحن بيتم بعد مراجعة إثبات الدفع وموافقة الإدارة.</p>
    {s && <p role="status" className="font-medium">{remaining === 0 && !["done", "manual", "uncertain"].includes(s.status) ? "انتهت جلسة الدخول" : browserStatusText[s.status]}</p>}
    {s?.qr_image && remaining > 0 && <div className="space-y-2 text-center">
      <img src={s.qr_image} alt="كود تسجيل دخول TikTok الخاص بطلبك" width={240} height={240} className="mx-auto rounded-xl" />
      <p className="text-sm">افتح TikTok على موبايلك، امسح الكود ووافق على تسجيل الدخول.</p>
      <p className="text-xs text-muted-foreground">متبقي للجلسة {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")} — الكود بيتحدث أثناء الجلسة.</p>
    </div>}
    {s?.username && <div className="rounded-xl border border-border p-3 space-y-1"><p>الحساب: <b dir="ltr">@{s.username}</b></p><p>الرصيد وقت تسجيل الدخول: <b>{s.balance?.toLocaleString("ar-EG") ?? "غير متاح"}</b> عملة</p><p className="text-xs text-muted-foreground">الحساب ظاهر للإدارة مع الطلب. لو مش حسابك، تواصل معاهم قبل الموافقة على الشحن.</p></div>}
    {s?.status === "done" && <p className="text-sm">عدد العملات المشحونة: {s.coins} — رقم العملية: <span dir="ltr">{s.receipt}</span></p>}
    {s?.status === "uncertain" && <p role="alert" className="text-sm text-destructive">ما تعملش طلب بديل لنفس الشحنة قبل مراجعة الإدارة لنتيجة الدفع.</p>}
    {canStart && <div className="space-y-3"><label className="flex gap-2 items-start text-sm"><Checkbox checked={consent} onCheckedChange={(v) => setConsent(v === true)} aria-label="موافقة جلسة الشحن" /><span>أوافق إن MG Pro يفتح جلسة TikTok مؤقتة على سيرفره عشان يشحن الحساب اللي هسجّل بيه. مش هنطلب كلمة سر؛ لو TikTok طلب تحقق إضافي هنتوقف للمتابعة.</span></label><Button disabled={!consent || start.isPending} onClick={() => start.mutate()}>{start.isPending ? "جاري بدء الجلسة..." : "إظهار كود دخول TikTok"}</Button></div>}
    {!q.data.eligible && !s && <p className="text-sm text-muted-foreground">تسجيل TikTok هيظهر بعد رفع إثبات الدفع.</p>}
    {start.isError && <p role="alert" className="text-sm text-destructive">{start.error.message}</p>}
  </section>;
}
