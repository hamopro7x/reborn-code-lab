import { useEffect, useState } from "react";
import { Clock3, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Elapsed waiting time, not a claim about the provider's expiry time. */
export function TikTokQrWait({ scanned, onStop }: { scanned: boolean; onStop: () => void }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return <div className="space-y-3 text-center">
    <ol aria-label="خطوات ربط حساب TikTok" className="grid grid-cols-3 gap-2 text-xs">
      <li className="rounded-lg bg-primary/10 p-2 text-primary">١ · الكود جاهز</li>
      <li className={`rounded-lg p-2 ${scanned ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>٢ · مسح الكود</li>
      <li className="rounded-lg bg-muted p-2 text-muted-foreground">٣ · موافقة TikTok</li>
    </ol>
    <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground"><Clock3 className="size-4" />مدة الانتظار: <span dir="ltr" className="font-mono tabular-nums">{String(Math.floor(seconds / 60)).padStart(2, "0")}:{String(seconds % 60).padStart(2, "0")}</span></p>
    <p className="flex items-start justify-center gap-2 text-xs text-muted-foreground"><Smartphone className="size-4 shrink-0" />{scanned ? "كمّل الموافقة في تطبيق TikTok على موبايلك، من غير إرسال كلمة سر أو رمز تحقق هنا." : "افتح تطبيق TikTok على موبايلك وامسح الكود. مدة الانتظار مش عدّاد صلاحية الكود."}</p>
    <Button type="button" variant="outline" size="sm" onClick={onStop}>إيقاف متابعة الكود</Button>
  </div>;
}