import { useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { AlertTriangle, ExternalLink, QrCode, LockKeyhole, ShieldCheck, Video, RefreshCw, Unlink, Users, Heart, Eye, MessageCircle, Share2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { TikTokQrLink } from "./TikTokQrLink";
import { TikTokRechargeButton } from "./TikTokRechargeButton";
import { startTikTokLink, listTikTokAccounts, getTikTokAccountData, unlinkTikTokAccount } from "@/lib/tiktok.functions";

type Account = { id: string; open_id: string; display_name: string; avatar_url: string | null; profile_url: string | null; bio_description: string | null; scope: string; linked_at: string };
type VideoItem = { id: string; title?: string; video_description?: string; duration?: number; cover_image_url?: string; embed_link?: string; share_url?: string; view_count?: number; like_count?: number; comment_count?: number; share_count?: number; create_time?: number };

export function TikTokAccountsPanel({ isAdmin }: { isAdmin: boolean }) {
  const qc = useQueryClient();
  const [qrOpen, setQrOpen] = useState(false);
  const refreshAccounts = useCallback(() => { void qc.invalidateQueries({ queryKey: ["mgpro-tiktok-accounts"] }); }, [qc]);
  const [selected, setSelected] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, { profile: any; videos: VideoItem[]; videosPermissionAvailable?: boolean }>>({});
  const accounts = useQuery({ queryKey: ["mgpro-tiktok-accounts"], queryFn: listTikTokAccounts, staleTime: 20_000 });
  const link = useMutation({ mutationFn: () => startTikTokLink(), onSuccess: ({ url }) => { window.location.assign(url); }, onError: (e: any) => toast.error(e?.message || "تعذر بدء ربط TikTok") });
  const load = useMutation({ mutationFn: (vars: { id: string }) => getTikTokAccountData({ data: vars }), onSuccess: (data, vars) => { setDetails(v => ({ ...v, [vars.id]: data })); toast.success("تم تحديث بيانات TikTok"); }, onError: (e: any) => toast.error(e?.message || "تعذر تحميل البيانات") });
  const unlink = useMutation({ mutationFn: (vars: { id: string }) => unlinkTikTokAccount({ data: vars }), onSuccess: () => { toast.success("تم فصل الحساب"); setSelected(null); qc.invalidateQueries({ queryKey: ["mgpro-tiktok-accounts"] }); }, onError: (e: any) => toast.error(e?.message || "تعذر فصل الحساب") });
  const fmt = (n?: number) => typeof n === "number" ? new Intl.NumberFormat("en-US", { notation: n > 9999 ? "compact" : "standard" }).format(n) : "—";

  return (
    <div className="space-y-4 text-right" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-black">حسابات TikTok</h2>
          <p className="mt-1 text-sm text-muted-foreground">عرض الحسابات والفيديوهات والإحصائيات المتاحة من TikTok. الربط وإدارة الحسابات للأدمن فقط.</p>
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
          const data = details[account.id];
          return <Card key={account.id}>
            <CardHeader className="pb-3"><div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3"><Avatar className="size-12"><AvatarImage src={account.avatar_url ?? undefined} /><AvatarFallback>TT</AvatarFallback></Avatar><div><CardTitle className="text-base">{account.display_name}</CardTitle><CardDescription>تم الربط {new Date(account.linked_at).toLocaleDateString("ar-EG")}</CardDescription></div></div>
              <div className="flex flex-wrap gap-2"><TikTokRechargeButton accountName={account.display_name} /><Button size="sm" variant="outline" onClick={() => { setSelected(selected === account.id ? null : account.id); if (!data) load.mutate({ id: account.id }); }} disabled={load.isPending}><Video className="ml-1 size-4" />{selected === account.id ? "إخفاء التفاصيل" : "عرض الفيديوهات"}</Button>{isAdmin && <Button size="sm" variant="ghost" onClick={() => { if (window.confirm("هل تريد فصل حساب TikTok؟")) unlink.mutate({ id: account.id }); }} disabled={unlink.isPending}><Unlink className="ml-1 size-4" />فصل</Button>}</div>
            </div></CardHeader>
            {selected === account.id && <CardContent className="space-y-4">
              {data?.profile && <div className="flex flex-wrap gap-3 text-sm"><Badge variant="secondary"><Users className="ml-1 size-3" /> المتابعون: {fmt(data.profile.follower_count)}</Badge><Badge variant="secondary"><Heart className="ml-1 size-3" /> الإعجابات: {fmt(data.profile.likes_count)}</Badge><Badge variant="secondary">الفيديوهات: {fmt(data.profile.video_count)}</Badge></div>}
              {load.isPending && load.variables?.id === account.id && !data ? <div className="p-5 text-center text-muted-foreground"><Loader2 className="mx-auto mb-2 size-5 animate-spin" />جاري جلب البيانات من TikTok...</div>
              : data?.videos?.length ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{data.videos.map(video => <div key={video.id} className="overflow-hidden rounded-xl border">
                {video.cover_image_url && <a href={video.share_url || video.embed_link || "#"} target="_blank" rel="noreferrer"><img src={video.cover_image_url} alt="" className="aspect-video w-full object-cover" loading="lazy" /></a>}
                <div className="space-y-2 p-3"><p className="line-clamp-2 text-sm font-semibold">{video.title || video.video_description || "فيديو TikTok"}</p><div className="flex flex-wrap gap-3 text-xs text-muted-foreground"><span><Eye className="ml-1 inline size-3" />{fmt(video.view_count)}</span><span><Heart className="ml-1 inline size-3" />{fmt(video.like_count)}</span><span><MessageCircle className="ml-1 inline size-3" />{fmt(video.comment_count)}</span><span><Share2 className="ml-1 inline size-3" />{fmt(video.share_count)}</span></div></div>
              </div>)}</div> : data ? <p className="text-sm text-muted-foreground">{data.videosPermissionAvailable === false ? "تم ربط الحساب وعرض بياناته، لكن TikTok لم يمنح التطبيق صلاحية قراءة الفيديوهات (video.list) حتى الآن." : "لا توجد فيديوهات متاحة لهذا الحساب."}</p> : null}
              <Button size="sm" variant="outline" onClick={() => load.mutate({ id: account.id })} disabled={load.isPending}><RefreshCw className="ml-2 size-4" />تحديث البيانات</Button>
            </CardContent>}
          </Card>;
        })}
      </div> : <Card><CardContent className="space-y-2 p-6 text-center"><Video className="mx-auto size-8 text-muted-foreground" /><p className="font-semibold">لا توجد حسابات مرتبطة حتى الآن</p><p className="text-sm text-muted-foreground">{isAdmin ? "ابدأ بربط حساب TikTok من الزر بالأعلى." : "سيظهر هنا الحساب بعد أن يربطه الأدمن."}</p></CardContent></Card>}
      <p className="text-xs leading-5 text-muted-foreground"><AlertTriangle className="ml-1 inline size-3.5" />البيانات المعروضة تعتمد على الصلاحيات التي وافق عليها TikTok. لا يتم نشر أو تعديل أي محتوى.</p>
    </div>
  );
}
