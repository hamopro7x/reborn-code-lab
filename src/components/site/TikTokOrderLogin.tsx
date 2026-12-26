import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useSearch } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { getOrderTikTokLink, startOrderTikTokLink } from "@/lib/tiktok-orders.functions";
import { TikTokBrowserSession } from "./TikTokBrowserSession";

export function TikTokOrderLogin({ orderCode, orderStatus }: { orderCode: string; orderStatus: string }) {
  return <TikTokBrowserSession orderCode={orderCode}><LegacyTikTokOrderLogin orderCode={orderCode} orderStatus={orderStatus} /></TikTokBrowserSession>;
}

function LegacyTikTokOrderLogin({ orderCode, orderStatus }: { orderCode: string; orderStatus: string }) {
  const getLink = useServerFn(getOrderTikTokLink);
  const startLink = useServerFn(startOrderTikTokLink);
  const search = useSearch({ strict: false }) as { tiktok?: string };
  const linked = useQuery({ queryKey: ["order-tiktok-link", orderCode, orderStatus], queryFn: () => getLink({ data: { order_code: orderCode } }), refetchInterval: 8000 });
  const start = useMutation({ mutationFn: () => startLink({ data: { order_code: orderCode } }), onSuccess: ({ url }) => { window.location.assign(url); } });
  return <section className="card-surface rounded-2xl p-6 mt-4 space-y-3" aria-label="حساب TikTok للشحن" dir="rtl">
    <h2 className="text-lg font-bold">حساب TikTok للشحن</h2>
    <p className="text-sm text-muted-foreground">بعد رفع إثبات الدفع، سجل دخول الحساب اللي عايز تشحنه. الحساب هيتربط بطلبك ويظهر للإدارة، من غير انتظار مراجعة الدفع.</p>
    <p className="text-xs text-muted-foreground">بنطلب الاسم والصورة فقط، من غير فيديوهات أو إحصائيات. مفيش دفع أو شحن تلقائي؛ التنفيذ بعد مراجعة إثبات الدفع.</p>
    {linked.isPending ? <p className="text-sm">جاري التحقق من حساب الطلب...</p>
      : linked.isError ? <p role="alert" className="text-sm text-destructive">{linked.error.message}</p>
      : linked.data?.account ? <div className="rounded-xl border border-border p-3"><p className="font-bold">الحساب المرتبط: {linked.data.account.display_name}</p><p className="text-sm text-muted-foreground">{linked.data.account.id ? "حسابك ظهر للإدارة مع الطلب. تابع حالة طلبك هنا." : "الإدارة فصلت الحساب، واسمه محفوظ في طلبك. تواصل مع الإدارة للمتابعة."}</p></div>
      : linked.data?.eligible ? <Button onClick={() => start.mutate()} disabled={start.isPending}>{start.isPending ? "جاري فتح TikTok..." : "تسجيل دخول TikTok للشحن"}</Button>
      : <p className="text-sm text-muted-foreground">تسجيل TikTok متاح بعد رفع إثبات الدفع، وللطلبات اللي لسه تحت المراجعة أو التنفيذ.</p>}
    {search.tiktok === "failed" && !linked.data?.account && <p role="alert" className="text-sm text-destructive">تسجيل TikTok ما اكتملش. حاول تاني من الزر، واختار الحساب المطلوب.</p>}
    {start.isError && <p role="alert" className="text-sm text-destructive">{start.error.message}</p>}
  </section>;
}