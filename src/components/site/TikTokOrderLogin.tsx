import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { getOrderTikTokLink, startOrderTikTokLink } from "@/lib/tiktok-orders.functions";

export function TikTokOrderLogin({ orderCode, orderStatus }: { orderCode: string; orderStatus: string }) {
  const getLink = useServerFn(getOrderTikTokLink);
  const startLink = useServerFn(startOrderTikTokLink);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");
  const linked = useQuery({
    queryKey: ["order-tiktok-link", orderCode, orderStatus],
    queryFn: () => getLink({ data: { order_code: orderCode } }),
    refetchInterval: 8000,
  });

  const beginLogin = async () => {
    setStarting(true);
    setStartError("");
    try {
      const result = await startLink({ data: { order_code: orderCode } });
      // Full-page navigation keeps TikTok's web login in this same browser.
      window.location.assign(result.url);
    } catch (error) {
      setStartError(error instanceof Error ? error.message : "تعذر بدء تسجيل TikTok");
      setStarting(false);
    }
  };

  return <section className="card-surface rounded-2xl p-6 mt-4 space-y-3" aria-label="حساب TikTok للشحن" dir="rtl">
    <h2 className="text-lg font-bold">حساب TikTok للشحن</h2>
    <p className="text-sm text-muted-foreground">سجّل دخولك إلى TikTok من نفس المتصفح، وبعد الرجوع إلى MG Pro افتح صفحة الشحن. مش هنطلب منك كلمة المرور أو رمز التحقق داخل موقعنا.</p>
    {linked.isPending ? <p className="text-sm text-muted-foreground">جاري التحقق من حساب الطلب...</p>
      : linked.isError ? <p role="alert" className="text-sm text-destructive">{linked.error.message}</p>
      : linked.data?.account ? <div className="rounded-xl border border-border p-4 space-y-4">
        <div className="flex items-center gap-3">
          {linked.data.account.avatar_url
            ? <img src={linked.data.account.avatar_url} alt="صورة حساب TikTok" width={64} height={64} loading="lazy" referrerPolicy="no-referrer" className="size-16 shrink-0 rounded-full object-cover border border-border" />
            : <div aria-hidden="true" className="size-16 shrink-0 rounded-full bg-muted flex items-center justify-center text-muted-foreground font-bold">TT</div>}
          <div className="min-w-0 space-y-1">
            <p className="font-bold break-words">{linked.data.account.display_name || "حساب TikTok"}</p>
            <p className="text-xs text-emerald-600 dark:text-emerald-400">تم ربط الحساب عبر TikTok الرسمي</p>
          </div>
        </div>
        <div className="rounded-lg bg-muted/50 p-3 space-y-1">
          <p className="text-sm font-semibold">رصيد عملات TikTok</p>
          <p className="text-sm text-muted-foreground">غير متاح عبر واجهة TikTok الرسمية المستخدمة لتسجيل الدخول.</p>
        </div>
        <p className="text-sm text-muted-foreground">{linked.data.account.id ? "الحساب مرتبط بطلبك وظهر للإدارة. افتح صفحة الشحن من نفس المتصفح وتأكد من الحساب قبل الدفع." : "تم فصل الربط النشط، لكن اسم الحساب محفوظ في الطلب. تواصل مع الإدارة للمتابعة."}</p>
      </div>
      : linked.data?.eligible ? <div className="space-y-3">
        <p className="text-sm text-muted-foreground">هنفتح تسجيل الدخول الرسمي على TikTok في نفس المتصفح. لو مش مسجّل، سجّل دخولك هناك وارجع تلقائيًا لطلبك.</p>
        <Button onClick={() => void beginLogin()} disabled={starting}>
          {starting ? "جاري فتح TikTok..." : "تسجيل الدخول إلى TikTok والشحن"}
        </Button>
        {startError && <p role="alert" className="text-sm text-destructive">{startError}</p>}
      </div>
      : <p className="text-sm text-muted-foreground">تسجيل TikTok متاح بعد رفع إثبات الدفع، وللطلبات اللي لسه تحت المراجعة أو التنفيذ.</p>}
  </section>;
}
