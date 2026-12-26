import { useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { AlertTriangle, ExternalLink, QrCode, LockKeyhole, ShieldCheck, Unlink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { TikTokQrLink } from "./TikTokQrLink";
import { TikTokRechargeButton } from "./TikTokRechargeButton";
import { startTikTokLink, listTikTokAccounts, unlinkTikTokAccount } from "@/lib/tiktok.functions";

type Account = { id: string; open_id: string; display_name: string; avatar_url: string | null; profile_url: string | null; bio_description: string | null; scope: string; linked_at: string };

export function TikTokAccountsPanel({ isAdmin }: { isAdmin: boolean }) {
  const qc = useQueryClient();
  const [qrOpen, setQrOpen] = useState(false);
  const refreshAccounts = useCallback(() => { void qc.invalidateQueries({ queryKey: ["mgpro-tiktok-accounts"] }); }, [qc]);
  const accounts = useQuery({ queryKey: ["mgpro-tiktok-accounts"], queryFn: listTikTokAccounts, staleTime: 20_000 });
  const link = useMutation({ mutationFn: () => startTikTokLink(), onSuccess: ({ url }) => { window.location.assign(url); }, onError: (e: any) => toast.error(e?.message || "تعذر بدء ربط TikTok") });
  const unlink = useMutation({ mutationFn: (vars: { id: string }) => unlinkTikTokAccount({ data: vars }), onSuccess: () => { toast.success("تم فصل الحساب"); qc.invalidateQueries({ queryKey: ["mgpro-tiktok-accounts"] }); }, onError: (e: any) => toast.error(e?.message || "تعذر فصل الحساب") });

  return (
    <div className="space-y-4 text-right" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-black">حسابات TikTok</h2>
          <p className="mt-1 text-sm text-muted-foreground">تسجيل دخول حسابات TikTok لشحن العملات فقط. الربط وإدارة الحسابات للأدمن فقط.</p>
        </div>
        <Badge variant="outline" className="gap-1"><ShieldCheck className="size-3.5" /> {isAdmin ? "إدارة الأدمن" : "عرض الموظفين فقط"}</Badge>
      </div>
      {isAdmin && <Card><CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-2"><LockKeyhole className="size-5 text-muted-foreground" /><div><p className="font-semibold">إدارة الربط</p><p className="text-xs text-muted-foreground">مفاتيح التطبيق والتشفير محفوظة في أسرار الخادم فقط.</p></div></div>
        <div className="flex flex-wrap gap-2"><Button onClick={() => setQrOpen(true)}><QrCode className="ml-2 size-4" />ربط حساب TikTok</Button><Button variant="ghost" size="sm" onClick={() => link.mutate()} disabled={link.isPending}><ExternalLink className="ml-1 size-4" />{link.isPending ? "جارٍ التحويل..." : "من المتصفح"}</Button></div>
        <TikTokQrLink open={qrOpen} onOpenChange={setQrOpen} onLinked={refreshAccounts} />
      </CardContent></Card>}
      {accounts.isLoading ? <div className="flex items-center justify-center gap-2 p-8 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> جاري تحميل الحسابات...</div>
      : accounts.isError ? <Card><CardContent className="p-5 text-sm text-destructive">تعذر تحميل الحسابات. حدّث الصفحة وحاول مرة أخرى.</CardContent></Card>
      : accounts.data?.length ? <div className="grid gap-4">
        {accounts.data.map((account: Account) => {
          return <Card key={account.id}>
            <CardHeader className="pb-3"><div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3"><Avatar className="size-12"><AvatarImage src={account.avatar_url ?? undefined} /><AvatarFallback>TT</AvatarFallback></Avatar><div><CardTitle className="text-base">{account.display_name}</CardTitle><CardDescription>تم الربط {new Date(account.linked_at).toLocaleDateString("ar-EG")}</CardDescription></div></div>
              <div className="flex flex-wrap gap-2"><TikTokRechargeButton accountName={account.display_name} />{isAdmin && <Button size="sm" variant="ghost" onClick={() => { if (window.confirm("هل تريد فصل حساب TikTok؟")) unlink.mutate({ id: account.id }); }} disabled={unlink.isPending}><Unlink className="ml-1 size-4" />فصل</Button>}</div>
            </div></CardHeader>
          </Card>;
        })}
      </div> : <Card><CardContent className="space-y-2 p-6 text-center"><QrCode className="mx-auto size-8 text-muted-foreground" /><p className="font-semibold">لا توجد حسابات مرتبطة حتى الآن</p><p className="text-sm text-muted-foreground">{isAdmin ? "ابدأ بربط حساب TikTok من الزر بالأعلى." : "سيظهر هنا الحساب بعد أن يربطه الأدمن."}</p></CardContent></Card>}
      <p className="text-xs leading-5 text-muted-foreground"><AlertTriangle className="ml-1 inline size-3.5" />الموقع يطلب من TikTok تسجيل الدخول فقط (الاسم والصورة)، بدون الوصول إلى الفيديوهات أو الإحصائيات.</p>
    </div>
  );
}
