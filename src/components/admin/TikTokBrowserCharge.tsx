import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { approveTikTokBrowserCharge } from "@/lib/tiktok-browser.functions";
import { browserStatusText, type BrowserSession } from "@/lib/tiktok/browser-rules";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";

export function TikTokBrowserCharge({ orderId, orderStatus, session, paymentEnabled }: { orderId: string; orderStatus: string; session: BrowserSession | null; paymentEnabled: boolean }) {
  const approveFn = useServerFn(approveTikTokBrowserCharge); const qc = useQueryClient();
  const [open, setOpen] = useState(false); const [coins, setCoins] = useState(""); const [max, setMax] = useState(""); const [currency, setCurrency] = useState<"USD" | "EGP" | "EUR" | "GBP" | "SAR" | "AED">("USD"); const [reviewed, setReviewed] = useState(false);
  const key = ["staff-tiktok-browser"];
  const approve = useMutation({ mutationFn: () => {
    if (!session?.username || !reviewed || !/^\d+$/.test(coins) || !/^\d+(\.\d{1,2})?$/.test(max)) throw new Error("راجع عدد العملات والحد الأقصى وموافقة المراجعة");
    return approveFn({ data: { order_id: orderId, generation: session.generation, username: session.username, coins: Number(coins), max_minor: Math.round(Number(max) * 100), currency } });
  }, onSuccess: async () => { setOpen(false); setReviewed(false); await qc.invalidateQueries({ queryKey: key }); } });
  if (!session) return null;
  return <div className="mt-3 rounded-xl border border-border p-3 space-y-2" dir="rtl">
    <p className="text-sm font-bold">جلسة شحن العميل داخل الموقع</p><p className="text-sm" role="status">{browserStatusText[session.status]}</p>
    {session.username && <p className="text-sm">الحساب: <b dir="ltr">@{session.username}</b> — الرصيد قبل الشحن: {session.balance} عملة</p>}
    {session.receipt && <p className="text-xs">إيصال TikTok: <span dir="ltr">{session.receipt}</span> — {session.coins} عملة</p>}
    {session.status === "authenticated" && (paymentEnabled
      ? <><p className="text-xs text-muted-foreground">راجع الباقة وإثبات الدفع والحساب. المبلغ هنا تكلفة TikTok، مش سعر بيع الباقة.</p><Button size="sm" disabled={orderStatus !== "confirmed"} onClick={() => { setReviewed(false); setOpen(true); }}>مراجعة وموافقة الشحن من نفس الجلسة</Button></>
      : <p className="text-xs text-amber-600">تم تسجيل الحساب وقراءة الرصيد من QR واحد. تنفيذ الخصم متوقف حاليًا لحين اعتماد إعدادات الدفع واختبارها.</p>)}
    <Dialog open={open} onOpenChange={setOpen}><DialogContent dir="rtl"><DialogHeader><DialogTitle>موافقة شحن @{session.username}</DialogTitle><DialogDescription>موافقة لعملية واحدة فقط؛ أي نتيجة غير مؤكدة هتوقف إعادة الدفع.</DialogDescription></DialogHeader>
      <label className="space-y-1 text-sm">عدد العملات المطابق للباقة<Input aria-label="عدد عملات الشحن" type="number" min="1" max="1000000" value={coins} onChange={(e) => setCoins(e.target.value)} /></label>
      <label className="space-y-1 text-sm">أقصى تكلفة مسموحة على كارت المتجر<Input aria-label="أقصى تكلفة للشحن" inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} /></label>
      <Select value={currency} onValueChange={(v) => setCurrency(v as typeof currency)}><SelectTrigger aria-label="عملة تكلفة TikTok"><SelectValue /></SelectTrigger><SelectContent>{["USD", "EGP", "EUR", "GBP", "SAR", "AED"].map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select>
      <label className="flex gap-2 items-start text-sm"><Checkbox aria-label="راجعت الدفع والحساب والباقة" checked={reviewed} onCheckedChange={(v) => setReviewed(v === true)} /><span>راجعت إثبات الدفع والحساب وعدد العملات، وبوافق على الخصم من كارت المتجر لحد المبلغ ده.</span></label>
      <Button disabled={!reviewed || approve.isPending} onClick={() => approve.mutate()}>{approve.isPending ? "جاري إرسال الموافقة..." : "تأكيد الموافقة على الخصم"}</Button>
      {approve.isError && <p role="alert" className="text-sm text-destructive">{approve.error.message}</p>}
    </DialogContent></Dialog>
  </div>;
}
