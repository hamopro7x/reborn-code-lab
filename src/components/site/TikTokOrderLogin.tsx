import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { checkOrderTikTokQrCode, getOrderTikTokLink, startOrderTikTokQrCode } from "@/lib/tiktok-orders.functions";

export function TikTokOrderLogin({ orderCode, orderStatus }: { orderCode: string; orderStatus: string }) {
  const [open, setOpen] = useState(false);
  return <section className="card-surface rounded-2xl p-6 mt-4 space-y-3" aria-label="حساب TikTok للشحن" dir="rtl">
    <h2 className="text-lg font-bold">حساب TikTok للشحن</h2>
    <p className="text-sm text-muted-foreground">اربط حسابك من خلال تسجيل TikTok الرسمي. مش هنطلب منك كلمة المرور أو رمز التحقق.</p>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button>تسجيل دخول TikTok للشحن</Button></DialogTrigger>
      <DialogContent dir="rtl" className="w-[calc(100%_-_2rem)] max-h-[90dvh] overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle>تسجيل دخول TikTok الرسمي</DialogTitle>
          <DialogDescription>امسح كود الدخول باستخدام تطبيق TikTok ووافق على مشاركة بيانات الملف الشخصي الأساسية.</DialogDescription>
        </DialogHeader>
        {open && <OrderTikTokAccountStatus orderCode={orderCode} orderStatus={orderStatus} />}
      </DialogContent>
    </Dialog>
  </section>;
}

function OrderTikTokAccountStatus({ orderCode, orderStatus }: { orderCode: string; orderStatus: string }) {
  const getLink = useServerFn(getOrderTikTokLink);
  const linked = useQuery({ queryKey: ["order-tiktok-link", orderCode, orderStatus], queryFn: () => getLink({ data: { order_code: orderCode } }), refetchInterval: 8000 });
  return <div className="space-y-3" dir="rtl">
    {linked.isPending ? <p className="text-sm">جاري التحقق من حساب الطلب...</p>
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
        <p className="text-sm text-muted-foreground">{linked.data.account.id ? "الحساب مرتبط بطلبك وظهر للإدارة. تابع حالة طلبك هنا." : "تم فصل الربط النشط، لكن اسم الحساب محفوظ في الطلب. تواصل مع الإدارة للمتابعة."}</p>
      </div>
      : linked.data?.eligible ? <OrderTikTokQr orderCode={orderCode} />
      : <p className="text-sm text-muted-foreground">تسجيل TikTok متاح بعد رفع إثبات الدفع، وللطلبات اللي لسه تحت المراجعة أو التنفيذ.</p>}
  </div>;
}

type QrPhase = "idle" | "loading" | "ready" | "scanned" | "error";

/** TikTok's official Login Kit QR authorization flow, displayed inside the order page. */
function OrderTikTokQr({ orderCode }: { orderCode: string }) {
  const startFn = useServerFn(startOrderTikTokQrCode); const checkFn = useServerFn(checkOrderTikTokQrCode); const qc = useQueryClient();
  const [phase, setPhase] = useState<QrPhase>("idle"); const [image, setImage] = useState(""); const [error, setError] = useState("");
  const session = useRef(""); const run = useRef(0);
  // Keep the latest server functions without restarting an authorization scan.
  const fns = useRef({ startFn, checkFn }); fns.current = { startFn, checkFn };
  const start = useCallback(async () => {
    const id = ++run.current; session.current = ""; setPhase("loading"); setError("");
    try {
      const res = await fns.current.startFn({ data: { order_code: orderCode } });
      const QRCode = (await import("qrcode")).default;
      const png = await QRCode.toDataURL(res.qrUrl, { margin: 2, width: 480, errorCorrectionLevel: "M" });
      if (id !== run.current) return;
      session.current = res.session; setImage(png); setPhase("ready");
    } catch (e) {
      if (id !== run.current) return;
      setError(e instanceof Error && e.message ? e.message : "تعذر إنشاء كود الدخول"); setPhase("error");
    }
  }, [orderCode]);
  useEffect(() => {
    let busy = false;
    const timer = window.setInterval(async () => {
      const current = session.current;
      if (busy || !current) return;
      busy = true;
      try {
        const res = await fns.current.checkFn({ data: { order_code: orderCode, session: current } });
        if (session.current !== current) return;
        if (res.status === "scanned") setPhase("scanned");
        else if (res.status === "expired") void start();
        else if (res.status === "linked") { session.current = ""; void qc.invalidateQueries({ queryKey: ["order-tiktok-link", orderCode] }); }
        else if (res.status === "failed") { session.current = ""; setError(res.message || "تعذر إكمال التسجيل"); setPhase("error"); }
      } catch { /* transient: keep polling */ } finally { busy = false; }
    }, 2000);
    return () => { window.clearInterval(timer); run.current++; session.current = ""; };
  }, [orderCode, start, qc]);
  if (phase === "idle") return <div className="space-y-3"><p className="text-sm">اضغط لإظهار كود TikTok الرسمي، ثم افتح تطبيق TikTok على موبايلك وامسح الكود ووافق على الربط.</p><Button onClick={() => void start()}>إظهار كود دخول TikTok</Button></div>;
  return <div className="space-y-3 text-center">
    <div className="mx-auto flex aspect-square w-full max-w-60 items-center justify-center overflow-hidden rounded-xl border border-border bg-white">
      {phase === "error" ? <div className="space-y-3 p-4"><p role="alert" dir="auto" className="break-words text-xs text-destructive">{error}</p><Button size="sm" variant="outline" onClick={() => void start()}>كود جديد</Button></div>
        : phase === "loading" || !image ? <p role="status" className="text-sm text-neutral-600">جاري تجهيز الكود...</p>
        : <img src={image} alt="كود تسجيل دخول TikTok الرسمي الخاص بطلبك" width={240} height={240} className={"size-full object-contain transition-opacity " + (phase === "scanned" ? "opacity-20" : "")} />}
    </div>
    <p role="status" className="text-sm text-muted-foreground">{phase === "scanned" ? "تم مسح الكود، وافق على تسجيل الدخول من موبايلك." : "افتح TikTok على موبايلك، امسح الكود ووافق على تسجيل الدخول."}</p>
  </div>;
}
