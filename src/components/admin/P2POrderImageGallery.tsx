import { useState } from "react";
import { ImageIcon, ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";

type OrderImage = { id: string; url: string; name: string; uploadedAt?: string };

export function P2POrderImageGallery({ images }: { images?: OrderImage[] }) {
  const [active, setActive] = useState<number | null>(null);
  const list = images ?? [];
  if (!list.length) {
    return <span className="text-xs text-muted-foreground">لا توجد صور</span>;
  }
  const current = active === null ? null : list[active];
  const move = (step: number) => setActive((old) => old === null ? null : (old + step + list.length) % list.length);

  return (
    <>
      <div className="flex min-w-32 items-center justify-center gap-1.5">
        {list.slice(0, 3).map((image, index) => (
          <button key={image.id} type="button" title={image.name} onClick={() => setActive(index)}
            className="size-11 overflow-hidden rounded-lg border border-border/70 bg-muted/30 transition hover:border-blue-400">
            <img src={image.url} alt={image.name} loading="lazy" className="h-full w-full object-cover" />
          </button>
        ))}
        {list.length > 3 && (
          <button type="button" onClick={() => setActive(3)} className="flex size-11 items-center justify-center rounded-lg border border-border/70 bg-muted/30 text-xs font-bold">
            +{list.length - 3}
          </button>
        )}
        <span className="mr-1 text-[10px] text-muted-foreground">{list.length} صورة</span>
      </div>
      {current && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/85 p-4" role="dialog" aria-modal="true" aria-label="صور أوردر P2P" onClick={() => setActive(null)}>
          <div className="relative flex max-h-[92vh] w-full max-w-5xl flex-col items-center gap-3" onClick={(event) => event.stopPropagation()}>
            <div className="flex w-full items-center justify-between text-white">
              <span className="text-xs">{active! + 1} / {list.length} · {current.name}</span>
              <Button variant="ghost" size="icon" className="text-white hover:bg-white/10" onClick={() => setActive(null)} aria-label="إغلاق"><X /></Button>
            </div>
            <img src={current.url} alt={current.name} className="max-h-[75vh] max-w-full rounded-lg object-contain" />
            {list.length > 1 && (
              <div className="flex items-center gap-3">
                <Button variant="outline" size="icon" onClick={() => move(-1)} aria-label="الصورة السابقة"><ChevronRight /></Button>
                <Button variant="outline" size="icon" onClick={() => move(1)} aria-label="الصورة التالية"><ChevronLeft /></Button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
