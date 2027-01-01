import { useCallback, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Checkbox } from "@/components/ui/checkbox";
import { AlertTriangle, ExternalLink, QrCode, LockKeyhole, ShieldCheck, Unlink, Loader2, RefreshCw, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { TikTokQrLink } from "./TikTokQrLink";
import { TikTokRechargeButton } from "./TikTokRechargeButton";
import { startTikTokLink, listTikTokAccounts, unlinkTikTokAccount } from "@/lib/tiktok.functions";
import { startTikTokAccountBalanceCheck, getTikTokAccountBalanceSession, confirmTikTokAccountBalance, cancelTikTokAccountBalanceCheck } from "@/lib/tiktok-balance.functions";
import type { BrowserSession } from "@/lib/tiktok/browser-rules";

type Account = {
  id: string;
  open_id: string;
  display_name: string;
  avatar_url: string | null;
  profile_url: string | null;
  bio_description: string | null;
  scope: string;
  linked_at: string;
  coin_balance: number | string | null;
  coin_balance_username: string | null;
  coin_balance_checked_at: string | null;
};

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
          <p className="mt-1 text-sm text-muted-foreground">ربط الحسابات وفحص رصيد العملات. الفحص يطلب تسجيل دخول QR وموافقة الأدمن قبل حفظ الرصيد.</p>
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
        {accounts.data.map((account: Account) => (
          <Card key={account.id}>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3"><Avatar className="size-12"><AvatarImage src={account.avatar_url ?? undefined} /><AvatarFallback>TT</AvatarFallback></Avatar><div><CardTitle className="text-base">{account.display_name}</CardTitle><CardDescription>تم الربط {new Date(account.linked_at).toLocaleDateString("ar-EG")}</CardDescription></div></div>
                <div className="flex flex-wrap gap-2"><TikTokRechargeButton accountName={account.display_name} />{isAdmin && <Button size="sm" variant="ghost" onClick={() => { if (window.confirm("هل تريد فصل حساب TikTok؟")) unlink.mutate({ id: account.id }); }} disabled={unlink.isPending}><Unlink className="ml-1 size-4" />فصل</Button>}</div>
              </div>
            </CardHeader>
            <CardContent className="pt-0">
              <TikTokAccountBalanceCheck account={account} isAdmin={isAdmin} onSaved={refreshAccounts} />
            </CardContent>
          </Card>
        ))}
      </div> : <Card><CardContent className="space-y-2 p-6 text-center"><QrCode className="mx-auto size-8 text-muted-foreground" /><p className="font-semibold">لا توجد حسابات مرتبطة حتى الآن</p><p className="text-sm text-muted-foreground">{isAdmin ? "ابدأ بربط حساب TikTok من الزر بالأعلى." : "سيظهر هنا الحساب بعد أن يربطه الأدمن."}</p></CardContent></Card>}
      <p className="text-xs leading-5 text-muted-foreground"><AlertTriangle className="ml-1 inline size-3.5" />رصيد العملات لا يأتي من OAuth الرسمي؛ يتم قراءته من صفحة TikTok بعد جلسة QR منفصلة، ولا يُحفظ إلا بعد مراجعة الأدمن لاسم المستخدم.</p>
    </div>
  );
}

function TikTokAccountBalanceCheck({ account, isAdmin, onSaved }: { account: Account; isAdmin: boolean; onSaved: () => void }) {
  const qc = useQueryClient();
  const [active, setActive] = useState(false);
  const [sameAccount, setSameAccount] = useState(false);
  const key = ["tiktok-account-balance-session", account.id];
  const startFn = useServerFn(startTikTokAccountBalanceCheck);
  const getFn = useServerFn(getTikTokAccountBalanceSession);
  const confirmFn = useServerFn(confirmTikTokAccountBalance);
  const cancelFn = useServerFn(cancelTikTokAccountBalanceCheck);

  const sessionQuery = useQuery({
    queryKey: key,
    queryFn: () => getFn({ data: { account_id: account.id } }),
    enabled: active,
    retry: 1,
    refetchInterval: (query) => {
      const s = query.state.data?.session as BrowserSession | null | undefined;
      return !s || ["queued", "starting", "qr_ready", "authenticated"].includes(s.status) ? 2500 : false;
    },
  });

  const start = useMutation({
    mutationFn: () => startFn({ data: { account_id: account.id } }),
    onSuccess: (result) => {
      qc.setQueryData(key, result);
      setSameAccount(false);
      setActive(true);
    },
    onError: (error: any) => toast.error(error?.message || "تعذر بدء فحص الرصيد"),
  });

  const confirm = useMutation({
    mutationFn: () => {
      const s = sessionQuery.data?.session as BrowserSession | null | undefined;
      if (!s || s.status !== "authenticated" || !sameAccount) throw new Error("راجع اسم المستخدم وأكد أنه نفس الحساب المرتبط");
      return confirmFn({ data: { account_id: account.id, generation: s.generation } });
    },
    onSuccess: async () => {
      toast.success("تم حفظ رصيد العملات بعد مراجعة الحساب");
      setSameAccount(false);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["mgpro-tiktok-accounts"] }),
        qc.invalidateQueries({ queryKey: key }),
      ]);
      onSaved();
    },
    onError: (error: any) => toast.error(error?.message || "تعذر تأكيد الرصيد"),
  });

  const cancel = useMutation({
    mutationFn: () => {
      const s = sessionQuery.data?.session as BrowserSession | null | undefined;
      if (!s) throw new Error("لا توجد جلسة نشطة");
      return cancelFn({ data: { account_id: account.id, generation: s.generation } });
    },
    onSuccess: async () => {
      setSameAccount(false);
      toast.success("تم إلغاء جلسة فحص الرصيد");
      await qc.invalidateQueries({ queryKey: key });
    },
    onError: (error: any) => toast.error(error?.message || "تعذر إلغاء الجلسة"),
  });

  const session = sessionQuery.data?.session as BrowserSession | null | undefined;
  const storedBalance = account.coin_balance === null ? null : Number(account.coin_balance);
  const busy = active && (!session || ["queued", "starting", "qr_ready", "authenticated"].includes(session.status));

  useEffect(() => { if (session?.status !== "authenticated") setSameAccount(false); }, [session?.status, session?.generation]);

  return (
    <div className="space-y-3 rounded-xl border border-border/70 bg-muted/20 p-3" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold">رصيد العملات</p>
          {storedBalance === null ? <p className="text-sm text-muted-foreground">لم يتم فحص الرصيد بعد</p> : <p className="text-lg font-black tabular-nums">{storedBalance.toLocaleString("en-US")} <span className="text-sm font-medium">عملة</span></p>}
          {account.coin_balance_username && <p className="text-xs text-muted-foreground" dir="ltr">@{account.coin_balance_username}</p>}
          {account.coin_balance_checked_at && <p className="text-xs text-muted-foreground">آخر فحص: {new Date(account.coin_balance_checked_at).toLocaleString("ar-EG")}</p>}
        </div>
        {isAdmin && <Button size="sm" variant="outline" onClick={() => { if (!active || session?.can_restart || ["balance_read", "expired", "manual"].includes(session?.status ?? "")) start.mutate(); else setActive(true); }} disabled={start.isPending || busy}>
          {start.isPending ? <Loader2 className="ml-2 size-4 animate-spin" /> : <RefreshCw className="ml-2 size-4" />}
          {storedBalance === null ? "فحص الرصيد" : "تحديث الرصيد"}
        </Button>}
      </div>
      {active && (sessionQuery.isLoading || start.isPending) && <p role="status" className="text-sm text-muted-foreground">جاري تجهيز جلسة TikTok...</p>}
      {sessionQuery.isError && <p role="alert" className="text-sm text-destructive">تعذر تحميل جلسة الفحص. حاول مرة أخرى.</p>}
      {(session?.status === "queued" || session?.status === "starting") && <p role="status" className="text-sm text-muted-foreground">جاري تجهيز كود الدخول...</p>}
      {session?.qr_image && session.status === "qr_ready" && <div className="space-y-2 text-center"><img src={session.qr_image} alt="كود فحص رصيد TikTok" width={220} height={220} className="mx-auto rounded-lg border bg-white p-2" /><p className="text-sm">افتح تطبيق TikTok على الموبايل وامسح الكود. لازم يكون نفس الحساب المرتبط هنا.</p></div>}
      {session?.status === "authenticated" && <div className="space-y-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
        <p className="text-sm font-semibold">تم تسجيل الدخول وقراءة الرصيد، راجع الحساب قبل الحفظ:</p>
        <p className="text-sm" dir="ltr">@{session.username}</p>
        <p className="text-xl font-black tabular-nums">{session.balance?.toLocaleString("en-US")} عملة</p>
        <label className="flex items-start gap-2 text-sm"><Checkbox checked={sameAccount} onCheckedChange={(v) => setSameAccount(v === true)} /><span>تأكدت أن اسم المستخدم الظاهر هو نفس حساب TikTok المرتبط باسم «{account.display_name}».</span></label>
        <Button size="sm" disabled={!sameAccount || confirm.isPending} onClick={() => confirm.mutate()}>{confirm.isPending ? <Loader2 className="ml-2 size-4 animate-spin" /> : <CheckCircle2 className="ml-2 size-4" />}تأكيد وحفظ الرصيد</Button>
      </div>}
      {session && ["queued", "starting", "qr_ready", "authenticated"].includes(session.status) && <div className="flex justify-start"><Button size="sm" variant="ghost" disabled={cancel.isPending} onClick={() => { if (window.confirm("إلغاء جلسة فحص الرصيد الحالية؟")) cancel.mutate(); }}>{cancel.isPending ? <Loader2 className="ml-2 size-4 animate-spin" /> : null}إلغاء الفحص</Button></div>}
      {session?.status === "balance_read" && <p role="status" className="flex items-center gap-2 text-sm text-emerald-600"><CheckCircle2 className="size-4" /> تم تأكيد الحساب وحفظ الرصيد.</p>}
      {session && ["manual", "expired"].includes(session.status) && <p role="alert" className="text-sm text-muted-foreground">انتهت جلسة الفحص أو احتاج TikTok تدخلاً يدويًا. يمكنك بدء فحص جديد.</p>}
    </div>
  );
}
