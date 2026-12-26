import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { getOrderTikTokLink } from "@/lib/tiktok-orders.functions";
import { TikTokBrowserSession } from "./TikTokBrowserSession";

export function TikTokOrderLogin({ orderCode, orderStatus }: { orderCode: string; orderStatus: string }) {
  const [open, setOpen] = useState(false);
  return <section className="card-surface rounded-2xl p-6 mt-4 space-y-3" aria-label="حساب TikTok للشحن" dir="rtl">
    <h2 className="text-lg font-bold">حساب TikTok للشحن</h2>
    <p className="text-sm text-muted-foreground">بعد رفع إثبات الدفع، افتح تسجيل الدخول من هنا. الحساب اللي تسجّل بيه هيظهر للإدارة مع طلبك.</p>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button>تسجيل دخول TikTok للشحن</Button></DialogTrigger>
      <DialogContent dir="rtl" className="w-[calc(100%_-_2rem)] max-h-[90dvh] overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle>تسجيل دخول TikTok للشحن</DialogTitle>
          <DialogDescription>تسجيل الدخول داخل صفحة طلبك، من غير فتح صفحة أو تبويب خارجي.</DialogDescription>
        </DialogHeader>
        {open && <TikTokBrowserSession orderCode={orderCode}><OrderTikTokAccountStatus orderCode={orderCode} orderStatus={orderStatus} /></TikTokBrowserSession>}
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
      : linked.data?.account ? <div className="rounded-xl border border-border p-3"><p className="font-bold">الحساب المرتبط: {linked.data.account.display_name}</p><p className="text-sm text-muted-foreground">{linked.data.account.id ? "حسابك ظهر للإدارة مع الطلب. تابع حالة طلبك هنا." : "الإدارة فصلت الحساب، واسمه محفوظ في طلبك. تواصل مع الإدارة للمتابعة."}</p></div>
      : linked.data?.eligible ? <p role="status" className="text-sm">تسجيل الدخول بكود QR داخل الطلب لسه مش جاهز على السيرفر. مش هنحوّلك لصفحة خارجية؛ تواصل مع الإدارة لاستكمال طلبك.</p>
      : <p className="text-sm text-muted-foreground">تسجيل TikTok متاح بعد رفع إثبات الدفع، وللطلبات اللي لسه تحت المراجعة أو التنفيذ.</p>}
  </div>;
}