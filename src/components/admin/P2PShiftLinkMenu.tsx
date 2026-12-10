import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { EyeOff, ImagePlus, Loader2, X, ArrowRight, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { getMyShiftsForLink, linkP2POrder, setMyP2PShiftHidden } from "@/lib/work.functions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { formatDateTime } from "@/lib/format";
import { supabase } from "@/integrations/supabase/client";

export function P2PShiftLinkMenu({ ledgerId, onLinked }: { ledgerId: string; onLinked?: () => void }) {
  const getShifts = useServerFn(getMyShiftsForLink);
  const link = useServerFn(linkP2POrder);
  const setHidden = useServerFn(setMyP2PShiftHidden);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [photosOpen, setPhotosOpen] = useState(false);
  const [evidenceFiles, setEvidenceFiles] = useState<File[]>([]);
  const [photosSaved, setPhotosSaved] = useState(false);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const photoPreviews = useMemo(() => evidenceFiles.map((file) => ({ file, url: URL.createObjectURL(file) })), [evidenceFiles]);
  useEffect(() => () => photoPreviews.forEach((item) => URL.revokeObjectURL(item.url)), [photoPreviews]);
  const mine = useQuery({
    queryKey: ["work-my-shifts-link", false],
    queryFn: () => getShifts({ data: {} }),
    enabled: open,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["work-my-shifts-link"] });

  const openPicker = (reset = false) => {
    if (reset) {
      setSelected(new Set());
      setEvidenceFiles([]);
      setPhotosSaved(false);
    }
    setPhotosOpen(false);
    setOpen(true);
  };

  const chooseShift = (shiftId: string, checked: boolean) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (checked) next.add(shiftId);
      else next.delete(shiftId);
      return next;
    });
    if (checked) {
      setOpen(false);
      setPhotosOpen(true);
    }
  };

  const saveVisibility = async (shiftId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await setHidden({ data: { shiftId, hidden: true } });
      if (!result.ok) { toast.error(result.error); return; }
      setSelected((previous) => { const next = new Set(previous); next.delete(shiftId); return next; });
      await qc.cancelQueries({ queryKey: ["work-my-shifts-link"] });
      qc.setQueriesData<NonNullable<typeof mine.data>>({ queryKey: ["work-my-shifts-link"] }, (previous) => previous ? {
        ...previous, shifts: previous.shifts.filter((shift) => shift.id !== shiftId),
      } : previous);
      await refresh();
      toast.success("تم إخفاء الشفت من قائمة الربط");
    } catch (error) { toast.error(error instanceof Error ? error.message : "تعذر حفظ الاختيار"); }
    finally { setBusy(false); }
  };

  const linkSelected = async () => {
    if (busy || !selected.size) return;
    if (evidenceFiles.length) {
      toast.error("ارفع الصور المختارة أولًا أو احذفها قبل تأكيد الربط");
      return;
    }
    if (!photosSaved) {
      toast.error("احفظ صور الأوردر أولًا، أو اختر المتابعة بدون صور");
      return;
    }
    setBusy(true);
    try {
      const result = await link({ data: { ledgerId, shiftIds: [...selected] } });
      if (!result.ok) { toast.error(result.error); return; }
      toast.success("تم رفع الصور وربط طلب P2P بالشفت بنجاح");
      setPhotosOpen(false);
      setSelected(new Set());
      setEvidenceFiles([]);
      setPhotosSaved(false);
      void qc.invalidateQueries({ queryKey: ["admin-employee-shifts"] });
      onLinked?.();
    } catch (error) { toast.error(error instanceof Error ? error.message : "تعذر حفظ الربط"); }
    finally { setBusy(false); }
  };

  const addEvidenceFiles = (list: FileList | null) => {
    if (!list?.length) return;
    const accepted = Array.from(list).filter((file) => {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        toast.error(`${file.name}: الصيغ المسموحة JPG وPNG وWEBP فقط`);
        return false;
      }
      if (file.size > 8 * 1024 * 1024) {
        toast.error(`${file.name}: الحد الأقصى للصورة 8MB`);
        return false;
      }
      return true;
    });
    setEvidenceFiles((previous) => {
      const next = [...previous, ...accepted].slice(0, 10);
      if (previous.length + accepted.length > 10) toast.error("الحد الأقصى 10 صور لكل أوردر");
      return next;
    });
    setPhotosSaved(false);
  };

  const uploadEvidence = async () => {
    if (uploadingPhotos || !evidenceFiles.length) return;
    setUploadingPhotos(true);
    let uploaded = 0;
    try {
      const { data: authData } = await supabase.auth.getUser();
      const userId = authData.user?.id;
      if (!userId) throw new Error("انتهت جلسة الموظف — سجّل الدخول مرة أخرى");
      for (const file of evidenceFiles) {
        const id = crypto.randomUUID();
        const ext = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
        const objectPath = `${ledgerId}/${userId}/${id}.${ext}`;
        const stored = await supabase.storage.from("p2p-order-evidence").upload(objectPath, file, {
          contentType: file.type,
          upsert: false,
        });
        if (stored.error) throw new Error(stored.error.message);
        const saved = await (supabase as any).from("work_p2p_order_images").insert({
          id, ledger_id: ledgerId, user_id: userId, object_path: objectPath,
          file_name: file.name.slice(0, 180), content_type: file.type, byte_size: file.size,
        });
        if (saved.error) {
          await supabase.storage.from("p2p-order-evidence").remove([objectPath]);
          throw new Error(saved.error.message);
        }
        uploaded++;
      }
      toast.success(`تم حفظ ${uploaded} صورة للأوردر. يمكنك الآن تأكيد الربط.`);
      setEvidenceFiles([]);
      setPhotosSaved(true);
    } catch (error) {
      if (uploaded) {
        const names = new Set(evidenceFiles.slice(0, uploaded));
        setEvidenceFiles((previous) => previous.filter((file) => !names.has(file)));
      }
      toast.error(error instanceof Error ? error.message : "تعذر رفع الصور");
    } finally {
      setUploadingPhotos(false);
    }
  };

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" onClick={() => openPicker(true)}>ربط</Button>
        </PopoverTrigger>
        <PopoverContent dir="rtl" className="w-[420px] max-w-[92vw] p-0" align="center">
          <div className="data-table-head px-3 py-2 text-center text-xs font-bold">شفتات {mine.data?.name ?? "الموظف"}</div>
          <div className="max-h-72 overflow-y-auto">
            {mine.isPending ? <Loader2 className="mx-auto my-4 size-4 animate-spin" /> : mine.isError ? (
              <div className="p-3 text-xs text-destructive" role="alert">{mine.error.message}<Button size="sm" variant="ghost" onClick={() => void mine.refetch()}>إعادة المحاولة</Button></div>
            ) : mine.data.shifts.length ? (
              <table className="data-table w-full text-right text-xs">
                <thead><tr><th className="w-8">✓</th><th>الحالة</th><th>الشفت</th><th>الإجراء</th></tr></thead>
                <tbody>{mine.data.shifts.map((shift) => (
                  <tr key={shift.id}>
                    <td className="p-2"><Checkbox aria-label={`اختيار شفت ${formatDateTime(shift.startedAt)}`} checked={selected.has(shift.id)} disabled={busy || (!selected.has(shift.id) && selected.size >= 100)} onCheckedChange={(checked) => chooseShift(shift.id, checked === true)} /></td>
                    <td className="p-2">{shift.endedAt ? "منتهي" : "مفتوح"}</td>
                    <td className="p-2 text-xs tabular-nums">{formatDateTime(shift.startedAt)}</td>
                    <td className="p-2"><Button size="sm" variant="ghost" disabled={busy} onClick={() => void saveVisibility(shift.id)}><EyeOff />إخفاء</Button></td>
                  </tr>
                ))}</tbody>
              </table>
            ) : <p className="py-4 text-center text-xs text-muted-foreground">لا توجد شفتات</p>}
          </div>
          <div className="border-t border-border p-2 text-center">
            <Button size="sm" disabled={!selected.size || mine.isError} onClick={() => { setOpen(false); setPhotosOpen(true); }}>التالي: صور الأوردر ({selected.size})</Button>
          </div>
        </PopoverContent>
      </Popover>

      {photosOpen && (
        <div className="fixed inset-0 z-[100] bg-black/60" dir="rtl" role="presentation">
          <button type="button" aria-label="إغلاق نافذة صور الأوردر" className="absolute inset-0 cursor-default" onClick={() => setPhotosOpen(false)} />
          <aside role="dialog" aria-modal="true" aria-labelledby="p2p-evidence-title" className="fixed inset-y-0 right-0 z-[101] flex h-full w-full max-w-md flex-col border-l border-border bg-background shadow-2xl">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div>
                <h2 id="p2p-evidence-title" className="text-sm font-bold">إضافة صور قبل ربط أوردر P2P</h2>
                <p className="mt-1 text-[11px] text-muted-foreground">تم اختيار {selected.size} شفت — الصور ستُحفظ لهذا الأوردر فقط</p>
              </div>
              <Button size="icon" variant="ghost" disabled={uploadingPhotos || busy} onClick={() => setPhotosOpen(false)} aria-label="إغلاق"><X /></Button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs">
                <div className="mb-2 font-semibold">الشفتات المحددة</div>
                <div className="flex flex-wrap gap-2">
                  {[...selected].map((id) => {
                    const shift = mine.data?.shifts.find((item) => item.id === id);
                    return <span key={id} className="rounded-md bg-muted px-2 py-1">{shift ? formatDateTime(shift.startedAt) : id.slice(0, 8)}</span>;
                  })}
                </div>
                <Button variant="ghost" size="sm" className="mt-2" disabled={busy || uploadingPhotos} onClick={() => openPicker(false)}>إضافة أو تعديل الشفتات</Button>
              </div>
              <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-blue-500/50 bg-blue-500/5 px-4 py-8 text-center hover:bg-blue-500/10">
                <ImagePlus className="size-7 text-blue-400" />
                <span className="text-sm font-semibold">اختيار صور الأوردر</span>
                <span className="text-[11px] text-muted-foreground">يمكن اختيار عدة صور مرة واحدة · JPG / PNG / WEBP · 8MB للصورة</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" disabled={uploadingPhotos || evidenceFiles.length >= 10 || photosSaved} onChange={(event) => { addEvidenceFiles(event.target.files); event.currentTarget.value = ""; }} />
              </label>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">الصور المختارة</span>
                <span className="text-muted-foreground">{evidenceFiles.length} / 10</span>
              </div>
              {photoPreviews.length ? (
                <div className="grid grid-cols-2 gap-3">
                  {photoPreviews.map(({file,url}) => (
                    <div key={`${file.name}-${file.size}-${file.lastModified}`} className="relative overflow-hidden rounded-xl border border-border bg-muted/20">
                      <img src={url} alt={file.name} className="h-32 w-full object-cover" />
                      <div className="truncate px-2 py-1 text-[10px] text-muted-foreground">{file.name}</div>
                      <button type="button" aria-label={`حذف ${file.name}`} title="إزالة الصورة" disabled={uploadingPhotos} onClick={() => setEvidenceFiles((previous) => previous.filter((item) => item !== file))} className="absolute left-2 top-2 rounded-full bg-black/75 p-1.5 text-white disabled:opacity-50"><X className="size-3" /></button>
                    </div>
                  ))}
                </div>
              ) : photosSaved ? (
                <p className="flex items-center justify-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 py-6 text-center text-xs text-emerald-500"><CheckCircle2 className="size-4" />تم حفظ الصور بنجاح، يمكنك تأكيد الربط الآن.</p>
              ) : <p className="rounded-lg border border-border/60 py-8 text-center text-xs text-muted-foreground">لم يتم اختيار صور بعد.</p>}
            </div>
            <div className="space-y-2 border-t border-border p-4">
              {photosSaved ? (
                <Button className="w-full" disabled={busy || !selected.size} onClick={() => void linkSelected()}>
                  {busy && <Loader2 className="ml-2 size-4 animate-spin" />}
                  تأكيد ربط الطلب بالشفت ({selected.size})
                </Button>
              ) : (
                <Button className="w-full" disabled={uploadingPhotos || !evidenceFiles.length} onClick={() => void uploadEvidence()}>
                  {uploadingPhotos && <Loader2 className="ml-2 size-4 animate-spin" />}
                  رفع الصور والمتابعة ({evidenceFiles.length})
                </Button>
              )}
              {!photosSaved && <Button variant="outline" className="w-full" disabled={uploadingPhotos || busy} onClick={() => setPhotosSaved(true)}>متابعة بدون صور</Button>}
              <Button variant="ghost" className="w-full" disabled={uploadingPhotos || busy} onClick={() => openPicker(false)}><ArrowRight className="ml-2 size-4" />رجوع لاختيار الشفتات</Button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
