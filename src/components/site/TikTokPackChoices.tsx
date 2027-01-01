import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Coins, CheckCircle2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useCurrency } from "@/lib/currency-context";
import { computeDiscountedPrice, convertFromEgp, formatPrice } from "@/lib/format";

export function TikTokPackChoices({ categoryId, selectedId }: { categoryId: string; selectedId: string }) {
  const { currency, rates } = useCurrency();
  const packs = useQuery({
    queryKey: ["tiktok-pack-choices", categoryId],
    queryFn: async () => {
      const { data, error } = await supabase.from("products").select("id,name,slug,base_price_egp,discount_percent").eq("category_id", categoryId).eq("active", true).order("sort_order").order("id");
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 60_000,
  });
  return <section className="mt-6 space-y-3" dir="rtl" aria-label="باقات عملات TikTok">
    <h2 className="text-lg font-bold">اختار باقة العملات</h2>
    <p className="text-xs text-muted-foreground">الباقات والأسعار من منتجات MG Pro. الشحن يدوي بعد تأكيد الموظف للدفع؛ مفيش خصم تلقائي.</p>
    {packs.isPending && <p role="status" className="text-sm text-muted-foreground">جاري تحميل الباقات...</p>}
    {packs.isError && <p role="alert" className="text-sm text-destructive">تعذر تحميل باقي الباقات. الباقة الحالية ما زالت متاحة.</p>}
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
      {(packs.data ?? []).map((pack) => <Link key={pack.id} to="/product/$slug" params={{ slug: pack.slug }} aria-current={pack.id === selectedId ? "page" : undefined}
        className={`relative rounded-xl border p-4 text-center space-y-3 transition-colors ${pack.id === selectedId ? "border-primary bg-primary/10" : "border-border bg-card hover:border-primary/50"}`}>
        {pack.id === selectedId && <CheckCircle2 className="absolute top-2 left-2 size-4 text-primary" />}
        <Coins className="size-8 mx-auto text-primary" />
        <span className="block text-sm font-bold break-words">{pack.name}</span>
        <span className="block font-black text-primary" dir="ltr">{formatPrice(convertFromEgp(computeDiscountedPrice(Number(pack.base_price_egp), Number(pack.discount_percent ?? 0)), rates[currency.code] ?? 1, currency.code), currency)}</span>
      </Link>)}
    </div>
  </section>;
}