import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { getStoreTikTokAccount, startStoreTikTokLogin, checkStoreTikTokLogin } from "@/lib/tiktok-store.functions";
import { TikTokQrWait } from "./TikTokQrWait";

export function TikTokStoreLogin() {
  const [open, setOpen] = useState(false);
  return <section className="card-surface mb-6 rounded-2xl p-5 space-y-3" dir="rtl" aria-label="تسجيل TikTok من المتجر">
    <h1 className="text-lg font-bold">حساب TikTok</h1>
    <p className="text-sm text-muted-foreground">سجّل بحسابك بكود QR من هنا، من غير ما تعمل طلب شراء. الشحن يدوي بعد مراجعة الموظف للإيصال.</p>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button>تسجيل دخول TikTok</Button></DialogTrigger>
      <DialogContent dir="rtl" className="max-w-sm w-[calc(100%_-_2rem)] max-h-[90dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>تسجيل TikTok من المتجر</DialogTitle><DialogDescription>امسح الكود بتطبيق TikTok على موبايلك ووافق. ده ربط لحسابك بالمتجر، مش دخول لصفحة عملات TikTok.</DialogDescription></DialogHeader>
        {open && <StoreQr />}
      </DialogContent>
    </Dialog>
  </section>;
}

function StoreQr() {
  const getAccount = useServerFn(getStoreTikTokAccount);
  const start = useServerFn(startStoreTikTokLogin);
  const check = useServerFn(checkStoreTikTokLogin);
  const qc = useQueryClient();
  const account = useQuery({ queryKey: ["store-tiktok-account"], queryFn: () => getAccount(), retry: false });
  const [image, setImage] = useState("");
  const [active, setActive] = useState(false);
  const [status, setStatus] = useState("");
  const generation = useRef(0);
  const checkRef = useRef(check); checkRef.current = check;
  const login = useMutation({ mutationFn: async () => {
    const id = ++generation.current;
    setActive(false); setImage(""); setStatus("");
    const result = await start();
    const QRCode = (await import("qrcode")).default;
    const png = await QRCode.toDataURL(result.qrUrl, { width: 480, margin: 2 });
    if (id === generation.current) { setImage(png); setActive(true); }
  } });
  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const result = await checkRef.current();
        if (stopped) return;
        if (result.status === "linked") {
          setActive(false); setImage(""); setStatus("تم تسجيل حسابك بنجاح");
          await qc.invalidateQueries({ queryKey: ["store-tiktok-account"] }); return;
        }
        if (result.status === "expired" || result.status === "failed") {
          setActive(false); setImage(""); setStatus(result.message || "الكود انتهى أو اترفض؛ اطلب كود جديد"); return;
        }
        if (result.status === "scanned") setStatus("تم مسح الكود، وافق من موبايلك");
      } catch { /* retain this QR on transient network failure */ }
      if (!stopped) timer = setTimeout(() => void poll(), 3000);
    };
    timer = setTimeout(() => void poll(), 3000);
    return () => { stopped = true; clearTimeout(timer); };
  }, [active, qc]);
  useEffect(() => () => { generation.current++; }, []);
  return <div className="space-y-3 text-center">
    {account.isPending ? <p role="status">جاري التحقق من حسابك...</p> : account.data && <p className="font-bold" dir="auto">الحساب المسجّل: {account.data.name}</p>}
    {account.isError && <p role="alert">تعذر التحقق من الحساب الحالي</p>}
    {image && <img src={image} alt="كود تسجيل TikTok من المتجر" width={240} height={240} className="mx-auto rounded-xl" />}
    {image && active && <TikTokQrWait key={image} scanned={status === "تم مسح الكود، وافق من موبايلك"} onStop={() => { generation.current++; setActive(false); setImage(""); setStatus("تم إيقاف المتابعة هنا؛ تقدر تطلب كود جديد. ده مش إلغاء لموافقة تمت على TikTok."); }} />}
    {status && <p role="status" className="text-sm">{status}</p>}
    {login.isError && <p role="alert" className="text-sm text-destructive">{login.error.message}</p>}
    {(!active || login.isPending) && <Button disabled={login.isPending || account.isPending} onClick={() => login.mutate()}>{login.isPending ? "جاري تجهيز الكود..." : account.data ? "تسجيل حساب تاني" : "إظهار كود QR"}</Button>}
    <p className="text-xs text-muted-foreground">من غير كلمة سر ومن غير فتح تبويب خارجي. حسابك بيظهر للإدارة؛ التسجيل لوحده مش طلب شحن.</p>
  </div>;
}