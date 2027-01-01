import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Loader2, RefreshCw, ShieldCheck, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { TikTokQrWait } from "./TikTokQrWait";
import { getOrderTikTokLink, startOrderTikTokQrCode, checkOrderTikTokQrCode } from "@/lib/tiktok-orders.functions";

type QrStatus = "wait" | "scanned" | "expired" | "linked" | "failed";

export function TikTokOrderQrLogin({ orderCode }: { orderCode: string }) {
  const qc = useQueryClient();
  const getLink = useServerFn(getOrderTikTokLink);
  const startQr = useServerFn(startOrderTikTokQrCode);
  const checkQr = useServerFn(checkOrderTikTokQrCode);
  const [consent, setConsent] = useState(false);
  const [session, setSession] = useState("");
  const [qrImage, setQrImage] = useState("");
  const [qrStatus, setQrStatus] = useState<QrStatus | null>(null);
  const [qrError, setQrError] = useState("");

  const linkQuery = useQuery({
    queryKey: ["order-tiktok-link", orderCode],
    queryFn: () => getLink({ data: { order_code: orderCode } }),
    refetchInterval: (query) => query.state.data?.account ? false : 8000,
    retry: 1,
  });

  const start = useMutation({
    mutationFn: async () => {
      const result = await startQr({ data: { order_code: orderCode } });
      const QRCode = (await import("qrcode")).default;
      const image = await QRCode.toDataURL(result.qrUrl, { margin: 2, width: 480, errorCorrectionLevel: "M" });
      return { session: result.session, image };
    },
    onSuccess: ({ session: nextSession, image }) => {
      setSession(nextSession);
      setQrImage(image);
      setQrStatus("wait");
      setQrError("");
      setConsent(false);
    },
  });

  useEffect(() => {
    if (!session) return;
    let active = true;
    let busy = false;
    const poll = async () => {
      if (!active || busy) return;
      busy = true;
      try {
        const result = await checkQr({ data: { order_code: orderCode, session } });
        if (!active) return;
        setQrStatus(result.status);
        if (result.status === "linked") {
          setSession("");
          setQrImage("");
          await qc.invalidateQueries({ queryKey: ["order-tiktok-link", orderCode] });
        } else if (result.status === "failed") {
          setQrError(result.message || "تعذر إكمال تسجيل الدخول من TikTok.");
          setSession("");
          setQrImage("");
        } else if (result.status === "expired") {
          setSession("");
          setQrImage("");
        }
      } catch {
        // Temporary network failures are retried by the next poll.
      } finally {
        busy = false;
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 2000);
    return () => { active = false; window.clearInterval(timer); };
  }, [session, orderCode, checkQr, qc]);

  const data = linkQuery.data;
  const account = data?.account;
  const canStart = !!data?.eligible && !account && !session && (!qrStatus || qrStatus === "expired" || qrStatus === "failed");

  if (linkQuery.isPending) {
    return <section className="card-surface rounded-2xl p-6 mt-4" dir="rtl"><p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />جاري تجهيز تسجيل TikTok الرسمي...</p></section>;
  }

  if (linkQuery.isError || !data?.isRecharge) return null;

  return (
    <section className="card-surface rounded-2xl p-6 mt-4 space-y-4" aria-label="تسجيل حساب TikTok الرسمي للطلب" dir="rtl">
      <div className="space-y-1">
        <h2 className="text-lg font-bold">ربط حساب TikTok بطلبك</h2>
        <p className="text-sm text-muted-foreground">استخدم كود TikTok الرسمي مرة واحدة لربط الحساب بهذا الطلب. كلمة المرور ورمز التحقق لا يمران عبر MG Pro.</p>
      </div>

      {account ? (
        <div className="space-y-3">
          <div className="flex items-center gap-3 rounded-xl border border-border p-4">
            {account.avatar_url
              ? <img src={account.avatar_url} alt="صورة حساب TikTok" width={64} height={64} referrerPolicy="no-referrer" className="size-16 rounded-full object-cover" />
              : <div className="size-16 rounded-full bg-muted flex items-center justify-center"><UserRound className="size-7 text-muted-foreground" /></div>}
            <div className="min-w-0">
              <p className="font-bold break-words">{account.display_name || "حساب TikTok"}</p>
              <p className="flex items-center gap-1 text-xs text-emerald-600"><CheckCircle2 className="size-3.5" />تم تأكيد ربط الحساب عبر TikTok الرسمي</p>
            </div>
          </div>
          <div className="rounded-xl border border-border/70 bg-muted/20 p-3 space-y-1">
            <p className="text-sm font-semibold">رصيد عملات TikTok</p>
            <p className="text-sm text-muted-foreground">TikTok Login Kit لا يوفّر رصيد Coins ضمن بيانات الحساب المصرّح بها؛ لذلك لن نعرض رقمًا غير متحقق منه.</p>
          </div>
          <p className="flex items-start gap-2 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 size-4 shrink-0" />تم ربط الحساب بالطلب فقط. ربط الحساب لا ينفّذ شحنًا ولا يخصم أي مبلغ.</p>
        </div>
      ) : (
        <>
          {qrImage && session && (
            <div className="space-y-3 rounded-xl border border-border p-4 text-center">
              <p className="font-semibold">{qrStatus === "scanned" ? "تم مسح الكود، في انتظار موافقة TikTok..." : "امسح الكود من تطبيق TikTok ووافق على الربط"}</p>
              <img src={qrImage} alt="كود تسجيل الدخول الرسمي إلى TikTok" width={240} height={240} className="mx-auto rounded-lg bg-white p-2" />
              <p className="text-xs text-muted-foreground">الكود صالح لمدة 10 دقائق. عند انتهائه أنشئ كودًا جديدًا من نفس الطلب.</p>
              <TikTokQrWait key={session} scanned={qrStatus === "scanned"} onStop={() => { setSession(""); setQrImage(""); setQrStatus(null); setQrError(""); }} />
              {qrStatus === "scanned" && <p role="status" className="flex items-center justify-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" />جارٍ انتظار الموافقة...</p>}
            </div>
          )}
          {qrStatus === "linked" && <p role="status" className="text-sm text-emerald-600">تم ربط حساب TikTok بنجاح.</p>}
          {qrStatus === "expired" && <p role="status" className="text-sm text-amber-600">انتهت صلاحية الكود. أنشئ كودًا جديدًا.</p>}
          {qrStatus === "linked" && !account && <p role="status" className="flex items-center gap-2 text-sm text-emerald-600"><Loader2 className="size-4 animate-spin" />تمت موافقة TikTok، جاري تحميل بيانات الحساب...</p>}
          {(qrError || start.isError) && <p role="alert" className="text-sm text-destructive">{qrError || start.error?.message || "تعذر إكمال الربط"}</p>}
          {canStart && (
            <div className="space-y-3">
              <label className="flex items-start gap-2 text-sm">
                <Checkbox checked={consent} onCheckedChange={(value) => setConsent(value === true)} />
                <span>أوافق على ربط حساب TikTok بهذا الطلب ومشاركة الاسم وصورة الحساب الأساسية مع MG Pro. يتم حفظ رمز التفويض مشفرًا على الخادم لإدارة الربط، ويمكن فصل الحساب لاحقًا.</span>
              </label>
              <Button className="w-full" disabled={!consent || start.isPending} onClick={() => start.mutate()}>
                {start.isPending ? <><Loader2 className="ml-2 size-4 animate-spin" />جاري إنشاء الكود...</> : <><RefreshCw className="ml-2 size-4" />إنشاء QR الرسمي وربط الحساب</>}
              </Button>
            </div>
          )}
          {!data.eligible && <p className="text-sm text-muted-foreground">سيصبح ربط TikTok متاحًا بعد رفع إثبات الدفع ودخول الطلب مرحلة المراجعة.</p>}
          {!canStart && session && <p className="text-xs text-muted-foreground">اترك الصفحة مفتوحة حتى تنتهي موافقة TikTok.</p>}
        </>
      )}
      <div className="rounded-xl border border-border bg-muted/20 p-3 space-y-2 text-xs text-muted-foreground">
        <p className="font-semibold text-foreground">بعد ربط الحساب</p>
        <p>الموظف يراجع إيصال التحويل ويأكد الدفع، وبعدها ينفّذ الشحن يدويًا ويتابع طلبك. ربط الحساب وحده مش تأكيد للدفع أو الشحن.</p>
        <p>تسجيل الدخول الرسمي يثبت هوية الحساب الأساسية فقط؛ مش جلسة دخول على موقع العملات. مش هنعرض رصيد أو إيصال TikTok غير متحقق منه.</p>
      </div>
    </section>
  );
}
