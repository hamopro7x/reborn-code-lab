import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Unlink, Loader2, QrCode, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { listTikTokAccounts, unlinkTikTokAccount } from "@/lib/tiktok.functions";

type Account = {
  id: string;
  display_name: string;
  avatar_url: string | null;
  linked_at: string;
};

export function TikTokAccountsPanel({ isAdmin }: { isAdmin: boolean }) {
  const qc = useQueryClient();
  const accounts = useQuery({ queryKey: ["mgpro-tiktok-accounts"], queryFn: listTikTokAccounts, staleTime: 20_000 });
  const unlink = useMutation({
    mutationFn: (vars: { id: string }) => unlinkTikTokAccount({ data: vars }),
    onSuccess: () => { toast.success("تم فصل الربط القديم"); qc.invalidateQueries({ queryKey: ["mgpro-tiktok-accounts"] }); },
    onError: (e: any) => toast.error(e?.message || "تعذر فصل الحساب"),
  });

  return (
    <div className="space-y-4 text-right" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-black">حسابات TikTok المرتبطة</h2>
          <p className="mt-1 text-sm text-muted-foreground">ربط هوية حساب TikTok بالطلب عبر Login Kit الرسمي. لا تتاح قراءة رصيد Coins أو تنفيذ الشحن من واجهة تسجيل الدخول.</p>
        </div>
        <Badge variant="outline" className="gap-1"><ShieldCheck className="size-3.5" /> {isAdmin ? "إدارة الطلبات" : "متابعة"}</Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><QrCode className="size-5" /> ربط رسمي ومتابعة شحن يدوي</CardTitle>
          <CardDescription>العميل يقدر يسجل من المتجر دون شراء، أو يربط الحساب بطلبه بعد رفع الإيصال. تسجيل المتجر مش ربط تلقائي لأي طلب.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p>1. العميل يختار باقة TikTok ويرفع إثبات الدفع.</p>
          <p>2. من صفحة الطلب يمسح QR الرسمي ويوافق على مشاركة بيانات الحساب الأساسية.</p>
          <p>3. يظهر اسم الحساب وصورته للعميل والإدارة. رصيد Coins غير متاح عبر Login Kit.</p>
          <p>4. الموظف يراجع وصول الدفع ويؤكد الطلب، ثم ينفذ الشحن يدويًا. تسجيل الدخول لا ينفذ شحنًا أو خصمًا تلقائيًا.</p>
          <p className="text-xs text-muted-foreground">الربط الرسمي القديم عبر OAuth يظل محفوظًا كسجل سابق، لكنه ليس جزءًا من رحلة الشحن الموحدة ولا يقرأ رصيد العملات.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">سجلات حسابات TikTok</CardTitle>
          <CardDescription>بيانات الحسابات التي وافق أصحابها على ربطها. قد تشمل روابط الطلبات الحالية والسجلات السابقة.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {accounts.isLoading ? <div className="flex items-center gap-2 p-3 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> جاري تحميل السجلات...</div>
          : accounts.isError ? <p role="alert" className="text-sm text-destructive">تعذر تحميل سجلات الربط القديمة.</p>
          : accounts.data?.length ? (accounts.data as Account[]).map((account) => (
            <div key={account.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3">
              <div className="flex items-center gap-3">
                <Avatar className="size-10"><AvatarImage src={account.avatar_url ?? undefined} /><AvatarFallback>TT</AvatarFallback></Avatar>
                <div><p className="font-semibold">{account.display_name}</p><p className="text-xs text-muted-foreground">تاريخ الربط: {new Date(account.linked_at).toLocaleDateString("ar-EG")}</p></div>
              </div>
              {isAdmin && <Button size="sm" variant="ghost" disabled={unlink.isPending} onClick={() => { if (window.confirm("فصل سجل الربط القديم؟ لن يؤثر ذلك على طلبات الشحن السابقة.")) unlink.mutate({ id: account.id }); }}><Unlink className="ml-1 size-4" />فصل الربط القديم</Button>}
            </div>
          )) : <p className="text-sm text-muted-foreground">لا توجد سجلات ربط قديمة. لا تحتاج إنشاء ربط منفصل لطلبات الشحن الجديدة.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
