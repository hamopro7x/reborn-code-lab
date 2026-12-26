import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CreditCard } from "lucide-react";
import { listPublicPaymentMethods } from "@/lib/payments.functions";
import { supabase } from "@/integrations/supabase/client";
import { detectPlatform, detectPlatformFromLabel, PlatformBadge } from "@/components/site/PlatformIcon";
import {
  DEFAULT_FOOTER,
  FOOTER_KEY,
  FOOTER_QUERY_KEY,
  isInternal,
  isWhatsApp,
  normalizeFooter,
  type FooterLink,
} from "@/lib/footer-config";

function FooterItem({
  link,
  compact,
  categorySlug,
}: {
  link: FooterLink;
  compact?: boolean;
  categorySlug?: string;
}) {
  const badgeClass = compact ? "size-[17px]" : "size-7 md:size-8";
  const iconClass = compact ? "size-[12px]" : "size-5 md:size-6";

  if (isInternal(link.href)) {
    return <Link to={link.href!}>{link.label}</Link>;
  }
  if (!link.href && categorySlug) {
    return (
      <Link to="/category/$slug" params={{ slug: categorySlug }} className="hover:text-foreground">
        {link.label}
      </Link>
    );
  }
  if (link.href) {
    const platform = isWhatsApp(link.href) ? "whatsapp" : detectPlatform(link.href);
    return (
      <a
        href={link.href}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1.5 hover:text-foreground md:gap-2"
      >
        <PlatformBadge platform={platform} className={badgeClass} iconClassName={iconClass} />
        {link.label}
      </a>
    );
  }
  const platformFromLabel = detectPlatformFromLabel(link.label);
  if (platformFromLabel) {
    return (
      <span className="inline-flex items-center gap-1.5 md:gap-2">
        <PlatformBadge platform={platformFromLabel} className={badgeClass} iconClassName={iconClass} />
        {link.label}
      </span>
    );
  }
  return <span>{link.label}</span>;
}

export function Footer() {
  const fetchPayments = useServerFn(listPublicPaymentMethods);
  const paymentsQ = useQuery({
    queryKey: ["public-payment-methods"],
    queryFn: () => fetchPayments({ data: {} }),
    staleTime: 5 * 60_000,
  });
  const { data } = useQuery({
    queryKey: FOOTER_QUERY_KEY,
    queryFn: async () => {
      const { data } = await supabase.from("site_settings").select("value").eq("key", FOOTER_KEY).maybeSingle();
      return normalizeFooter(data?.value);
    },
    staleTime: 5 * 60_000,
  });
  const cfg = data ?? DEFAULT_FOOTER;

  const { data: categories } = useQuery({
    queryKey: ["footer-categories"],
    queryFn: async () => {
      const { data } = await supabase
        .from("categories")
        .select("name,slug")
        .eq("active", true)
        .order("sort_order", { ascending: true });
      return (data ?? []) as { name: string; slug: string }[];
    },
    staleTime: 5 * 60_000,
  });

  const slugByName = new Map((categories ?? []).map((c) => [c.name.trim(), c.slug]));

  return (
    <footer className="mt-16 border-t border-border bg-card">
      <div
        className="container mx-auto grid gap-2 px-2 py-8 md:gap-8 md:px-4 md:py-12"
        style={{ gridTemplateColumns: `repeat(${Math.max(cfg.columns.length + 1, 1)}, minmax(0, 1fr))` }}
      >
        {cfg.columns.map((col, i) => {
          const compact = col.title.includes("منصات") || col.title.includes("تواصل");
          const isCategoriesCol = col.title.includes("أقسام") || col.title.includes("اقسام");
          // نعتمد دائمًا على ما حفظه الأدمن، ولا نستبدله بأقسام الموقع إلا لو العمود فاضي.
          const links =
            isCategoriesCol && col.links.length === 0 && (categories?.length ?? 0) > 0
              ? categories!.map((c) => ({ label: c.name.trim(), href: undefined }))
              : col.links;
          return (
            <div key={`${col.title}-${i}`}>
              <h4 className="mb-2 text-[11px] font-bold md:text-base">{col.title}</h4>
              <ul className="space-y-1 text-[11px] text-muted-foreground md:text-sm">
                {links.map((l, j) => (
                  <li key={`${l.label}-${j}`}>
                    <FooterItem link={l} compact={compact} categorySlug={slugByName.get(l.label.trim())} />
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        <div>
          <h4 className="mb-2 text-[11px] font-bold md:text-base">روابط مهمة</h4>
          <ul className="space-y-1 text-[11px] text-muted-foreground md:text-sm">
            <li><Link to="/about" className="hover:text-foreground">من نحن</Link></li>
            <li><Link to="/terms-of-service" className="hover:text-foreground">الشروط والأحكام</Link></li>
            <li><Link to="/privacy-policy" className="hover:text-foreground">سياسة الخصوصية</Link></li>
            <li><Link to="/refund-policy" className="hover:text-foreground">سياسة الاسترداد</Link></li>
          </ul>
        </div>
      </div>
      <section aria-label="طرق الدفع" className="container mx-auto px-4 pb-6">
        <h4 className="mb-3 text-sm font-bold">طرق الدفع</h4>
        {paymentsQ.isPending ? (
          <p role="status" className="text-xs text-muted-foreground">جاري تحميل طرق الدفع…</p>
        ) : paymentsQ.isError ? (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <p role="status">تعذّر تحميل طرق الدفع.</p>
            <button type="button" onClick={() => void paymentsQ.refetch()} className="underline">إعادة تحميل طرق الدفع</button>
          </div>
        ) : (paymentsQ.data?.length ?? 0) === 0 ? (
          <p className="text-xs text-muted-foreground">لا توجد طرق دفع متاحة حاليًا.</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {paymentsQ.data!.map((method) => {
              const icon = String(method.icon ?? "").trim();
              return (
                <li key={method.id} className="flex min-w-0 max-w-full items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                  {/^(https?:\/\/|\/)/i.test(icon) ? (
                    <img src={icon} alt="" width={24} height={24} loading="lazy" className="size-6 shrink-0 object-contain" />
                  ) : icon ? (
                    <span aria-hidden="true" className="shrink-0">{icon}</span>
                  ) : (
                    <CreditCard aria-hidden="true" className="size-5 shrink-0" />
                  )}
                  <span className="min-w-0 break-words">{method.name}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <div className="border-t border-border py-4 text-center text-xs text-muted-foreground">
        © {new Date().getFullYear()} {cfg.bottom_text}
      </div>
    </footer>
  );
}
