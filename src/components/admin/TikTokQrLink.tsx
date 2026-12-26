import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Loader2, RefreshCw, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { startTikTokQr, checkTikTokQr } from "@/lib/tiktok.functions";

type Phase = "loading" | "ready" | "scanned" | "error";

/** Links TikTok accounts by QR inside the panel: no tab leaves the site, and a fresh code appears after every link. */
export function TikTokQrLink({ open, onOpenChange, onLinked }: { open: boolean; onOpenChange: (v: boolean) => void; onLinked: () => void }) {
  const [phase, setPhase] = useState<Phase>("loading");
  const [image, setImage] = useState("");
  const [error, setError] = useState("");
  const [linked, setLinked] = useState<string[]>([]);
  const session = useRef("");
  const run = useRef(0);

  const start = useCallback(async () => {
    const id = ++run.current;
    session.current = "";
    setPhase("loading"); setError("");
    try {
      const res = await startTikTokQr();
      const QRCode = (await import("qrcode")).default;
      const png = await QRCode.toDataURL(res.qrUrl, { margin: 2, width: 520, errorCorrectionLevel: "M" });
      if (id !== run.current) return;
      session.current = res.session; setImage(png); setPhase("ready");
    } catch (e: any) {
      if (id !== run.current) return;
      setError(e?.message || "تعذر إنشاء كود الربط"); setPhase("error");
    }
  }, []);

  useEffect(() => {
    if (!open) { run.current++; session.current = ""; return; }
    setLinked([]);
    void start();
    let busy = false;
    const timer = window.setInterval(async () => {
      const current = session.current;
      if (busy || !current) return;
      busy = true;
      try {
        const res = await checkTikTokQr({ data: { session: current } });
        if (session.current !== current) return;
        if (res.status === "scanned") setPhase("scanned");
        else if (res.status === "expired") void start();
        else if (res.status === "linked") {
          toast.success("تم ربط حساب " + (res.name ?? "TikTok"));
          setLinked(v => [...v, res.name ?? "TikTok"]);
          onLinked();
          void start();
        } else if (res.status === "failed") { session.current = ""; setError(res.message || "تعذر إكمال الربط"); setPhase("error"); }
      } catch { /* transient: keep polling */ } finally { busy = false; }
    }, 2000);
    return () => { window.clearInterval(timer); run.current++; session.current = ""; };
  }, [open, start, onLinked]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="max-w-sm text-right">
        <DialogHeader className="text-right sm:text-right">
          <DialogTitle>ربط حساب TikTok</DialogTitle>
          <DialogDescription>العميل يفتح تطبيق TikTok على موبايله، يضغط على علامة المسح، ويصوّر الكود ده ثم يوافق.</DialogDescription>
        </DialogHeader>
        <div className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-xl border bg-white">
          {phase === "error" ? <div className="space-y-3 p-4 text-center"><p dir="auto" className="break-words text-xs text-destructive">{error}</p><Button size="sm" variant="outline" onClick={() => void start()}><RefreshCw className="ml-2 size-4" />حاول تاني</Button></div>
          : phase === "loading" || !image ? <Loader2 className="size-7 animate-spin text-neutral-500" />
          : <img src={image} alt="كود ربط TikTok" className={"size-full object-contain transition-opacity " + (phase === "scanned" ? "opacity-20" : "")} />}
        </div>
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          {phase === "scanned" ? <><Loader2 className="size-4 animate-spin" />تم مسح الكود، مستنيين الموافقة من الموبايل...</> : <><Smartphone className="size-4" />بعد كل ربط بيظهر كود جديد للعميل اللي بعده.</>}
        </p>
        {linked.length > 0 && <ul className="space-y-1 text-sm">{linked.map((name, i) => <li key={i} className="flex items-center gap-2"><CheckCircle2 className="size-4 text-primary" />{name}</li>)}</ul>}
      </DialogContent>
    </Dialog>
  );
}
