import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { getTikTokBrowserSession, startTikTokBrowserSession } from "@/lib/tiktok-browser.functions";
import { browserStatusText } from "@/lib/tiktok/browser-rules";
import { livePoll } from "@/lib/live-poll";

export function TikTokBrowserSession({ orderCode }: { orderCode: string }) {
  const get = useServerFn(getTikTokBrowserSession);
  const startFn = useServerFn(startTikTokBrowserSession);
  const qc = useQueryClient();
  const [consent, setConsent] = useState(false);
  const [now, setNow] = useState(Date.now);
  const queryKey = ["tiktok-browser", orderCode];
  const q = useQuery({
    queryKey,
    queryFn: () => get({ data: { order_code: orderCode } }),
    refetchInterval: (query) => query.state.data?.enabled ? livePoll(4000)(query) : false,
    retry: 1,
  });
  const start = useMutation({
    mutationFn: () => startFn({ data: { order_code: orderCode } }),
    onSuccess: (value) => { qc.setQueryData(queryKey, value); setConsent(false); },
  });
  const s = q.data?.session;

  useEffect(() => {
    if (!s || ["done", "uncertain", "manual", "expired"].includes(s.status)) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [s?.id, s?.generation, s?.status]);

  if (q.isPending) return <p className="text-sm mt-4" role="status">جاري تحميل مسار TikTok الموحد...</p>;
  if (q.isError) return <div className="card-surface rounded-2xl p-6 mt-4 space-y-3"><p role="alert">تعذر تحميل مسار TikTok الموحد</p><Button variant="outline" onClick={() => q.refetch()}>إعادة المحاولة</Button></div>;

  if (!q.data?.enabled) {
    return (
      <section aria-label="تسجيل وشحن TikTok" dir="rtl" className="card-surface rounded-2xl p-6 mt-4 space-y-2">
        <h2 className="text-lg font-bold">تسجيل TikTok وقراءة الرصيد والشحن — QR واحد</h2>
        <p className="text-sm text-muted-foreground">الخدمة الموحدة غير متاحة حاليًا. لن نفتح تسجيلًا أو QR بديلًا حتى لا يتوزع الحساب بين أكثر من جلسة.</p>
      </section>
    );
  }

  const remaining = s ? Math.max(0, Math.ceil((Date.parse(s.expires_at) - now) / 1000)) : 0;
  const terminal = s ? ["done", "manual", "uncertain", "expired"].includes(s.status) : false;
  const canStart = q.data.eligible && (!s || s.can_restart);

  return (
    <section aria-label="جلسة TikTok الموحدة للشحن" dir="rtl" className="card-surface rounded-2xl p-6 mt-4 space-y-4">
      <div className="space-y-1">
        <h2 className="text-lg font-bold">تسجيل TikTok وقراءة الرصيد والشحن — QR واحد</h2>
        <p className="text-sm text-muted-foreground">امسح الكود مرة واحدة من تطبيق TikTok. نفس الجلسة تسجّل الحساب، تقرأ رصيد العملات، وتظل مرتبطة بالطلب حتى مراجعة الإدارة والشحن.</p>
      </div>
      {s && <p role="status" className="font-medium">{remaining === 0 && !terminal ? "انتهت جلسة الدخول" : browserStatusText[s.status]}</p>}
      {s?.qr_image && s.status === "qr_ready" && remaining > 0 && (
        <div className="space-y-2 text-center">
          <img src={s.qr_image} alt="كود TikTok الموحد لتسجيل الحساب وقراءة الرصيد والشحن" width={240} height={240} className="mx-auto rounded-xl bg-white p-1" />
          <p className="text-sm">افتح تطبيق TikTok على الموبايل، امسح الكود ووافق على تسجيل الدخول.</p>
          <p className="text-xs text-muted-foreground">متبقي للجلسة {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")} — لا تحتاج QR آخر بعد تسجيل الدخول.</p>
        </div>
      )}
      {s?.username && (
        <div className="rounded-xl border border-border p-3 space-y-1">
          <p>حساب TikTok المسجّل للطلب: <b dir="ltr">@{s.username}</b></p>
          <p>رصيد العملات قبل الشحن: <b>{s.balance?.toLocaleString("ar-EG") ?? "غير متاح"}</b> عملة</p>
          <p className="text-xs text-muted-foreground">تم التقاط اسم الحساب والرصيد من نفس جلسة QR؛ لا تسجّل الدخول مرة ثانية ولا تمسح كودًا آخر لهذا الطلب.</p>
        </div>
      )}
      {s?.status === "approved" && <p className="text-sm">وافقت الإدارة على الشحن. سيستمر التنفيذ من جلسة QR نفسها.</p>}
      {s?.status === "charging" && <p role="alert" className="text-sm text-amber-600">عملية الشحن قيد التنفيذ. لا تعِد المحاولة ولا تغلق الجلسة.</p>}
      {s?.status === "done" && <p className="text-sm">عدد العملات المشحونة: {s.coins} — رقم العملية: <span dir="ltr">{s.receipt}</span></p>}
      {s?.status === "manual" && <p role="alert" className="text-sm text-destructive">توقفت الجلسة للمراجعة اليدوية. لا يوجد إعادة دفع تلقائية.</p>}
      {s?.status === "uncertain" && <p role="alert" className="text-sm text-destructive">نتيجة الدفع غير مؤكدة. لا تعمل طلبًا بديلًا قبل مراجعة الإدارة.</p>}
      {canStart && (
        <div className="space-y-3">
          <label className="flex gap-2 items-start text-sm">
            <Checkbox checked={consent} onCheckedChange={(v) => setConsent(v === true)} aria-label="الموافقة على جلسة TikTok الموحدة" />
            <span>أوافق على فتح جلسة TikTok واحدة مؤقتة لهذا الطلب لقراءة اسم الحساب ورصيد العملات، ثم استخدامها للشحن بعد مراجعة إثبات الدفع وموافقة الإدارة. لن نطلب كلمة السر أو رمز التحقق.</span>
          </label>
          <Button disabled={!consent || start.isPending} onClick={() => start.mutate()}>
            {start.isPending ? "جاري تجهيز جلسة QR..." : s ? "إعادة إنشاء QR لنفس الطلب" : "إظهار QR الموحد"}
          </Button>
        </div>
      )}
      {!q.data.eligible && !s && <p className="text-sm text-muted-foreground">سيظهر QR الموحد بعد رفع إثبات الدفع ودخول الطلب مرحلة المراجعة أو التنفيذ.</p>}
      {start.isError && <p role="alert" className="text-sm text-destructive">{start.error.message}</p>}
    </section>
  );
}
