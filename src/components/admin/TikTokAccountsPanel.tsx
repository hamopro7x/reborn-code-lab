import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertTriangle, ExternalLink, LockKeyhole, ShieldCheck, Video } from "lucide-react";

/**
 * TikTok account display workspace.
 * OAuth and token storage are intentionally not simulated here: the server-side
 * TikTok app credentials and approved scopes must be configured before enabling
 * account linking.
 */
export function TikTokAccountsPanel({ isAdmin }: { isAdmin: boolean }) {
  return (
    <div className="space-y-4 text-right" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-black">حسابات TikTok</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            عرض حساب TikTok المرتبط وبيانات الملف الشخصي والفيديوهات والإحصائيات التي تسمح بها صلاحيات TikTok.
          </p>
        </div>
        <Badge variant="outline" className="gap-1">
          <ShieldCheck className="size-3.5" />
          للأدمن والموظفين فقط
        </Badge>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <div className="rounded-xl bg-muted p-2"><Video className="size-5" /></div>
            <div>
              <CardTitle className="text-base">ربط حساب TikTok</CardTitle>
              <CardDescription>تسجيل دخول رسمي بموافقة صاحب الحساب — عرض فقط دون شحن أو نشر أو تعديل محتوى.</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm leading-6">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="size-4 text-amber-500" />
              التكامل لم يُفعّل بعد
            </div>
            <p className="mt-1 text-muted-foreground">
              يلزم إعداد OAuth على الخادم والتحقق من صلاحيات التطبيق ومفاتيح TikTok قبل السماح بالربط. لن نعرض بيانات تجريبية على أنها بيانات حقيقية.
            </p>
          </div>
          {isAdmin ? (
            <div className="flex items-start gap-2 rounded-xl bg-muted/50 p-3 text-sm leading-6">
              <LockKeyhole className="mt-1 size-4 shrink-0 text-muted-foreground" />
              <span>إعداد مفاتيح TikTok يتم في أسرار بيئة الخادم فقط، ولا تُكتب Client Secret داخل المتصفح أو قاعدة البيانات المكشوفة.</span>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              يمكنك مشاهدة الحسابات بعد إكمال الأدمن إعداد الربط. صلاحيات الربط والفصل والإعدادات محجوزة للأدمن.
            </p>
          )}
          <Button disabled className="w-full sm:w-auto">
            <ExternalLink className="ml-2 size-4" />
            {isAdmin ? "الربط الرسمي — بانتظار تهيئة الخادم" : "بانتظار ربط الأدمن"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
