import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { EyeOff, ImagePlus, Loader2, X, CheckCircle2 } from "lucide-react";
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
  type EvidenceItem = { id: string; file: File; url: string; objectPath?: string; status: "uploading" | "uploaded" | "error" | "deleting"; error?: string; recordDeleted?: boolean };
  const [evidenceItems, setEvidenceItems] = useState<EvidenceItem[]>([]);
  const evidenceItemsRef = useRef<EvidenceItem[]>([]);
  const [photosSaved, setPhotosSaved] = useState(false);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  useEffect(() => { evidenceItemsRef.current = evidenceItems; }, [evidenceItems]);
  useEffect(() => () => evidenceItemsRef.current.forEach((item) => URL.revokeObjectURL(item.url)), []);
  const mine = useQuery({
    queryKey: ["work-my-shifts-link", false],
    queryFn: () => getShifts({ data: {} }),
    enabled: open,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["work-my-shifts-link"] });

  const openPicker = (reset = false) => {
    if (reset) {
      setSelected(new Set());
      setEvidenceItems([]);
      setPhotosSaved(false);
    }
    setPhotosOpen(false);
    setOpen(true);
  };

  const chooseShift = (shiftId: string, checked: boolean) => {
    const next = new Set(selected);
    if (checked) next.add(shiftId);
    else next.delete(shiftId);
    setSelected(next);
    setPhotosOpen(next.size > 0);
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
    if (uploadingPhotos || evidenceItems.some((item) => item.status !== "uploaded")) {
      toast.error("انتظر حتى يكتمل رفع الصور أو احذف الصورة التي فشل رفعها");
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
      toast.success("تم ربط طلب P2P بالشفت بنجاح");
      setPhotosOpen(false);
      setSelected(new Set());
      setEvidenceItems([]);
      setPhotosSaved(false);
      void qc.invalidateQueries({ queryKey: ["admin-employee-shifts"] });
      onLinked?.();
    } catch (error) { toast.error(error instanceof Error ? error.message : "تعذر حفظ الربط"); }
    finally { setBusy(false); }
  };

  const addEvidenceFiles = async (list: FileList | null) => {
    if (!list?.length || uploadingPhotos) return;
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
    const remaining = Math.max(0, 10 - evidenceItems.length);
    const files = accepted.slice(0, remaining);
    if (accepted.length > remaining) toast.error("الحد الأقصى 10 صور لكل أوردر");
    if (!files.length) return;

    setUploadingPhotos(true);
    setPhotosSaved(false);
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const userId = authData.user?.id;
      if (!userId) throw new Error("انتهت جلسة الموظف — سجّل الدخول مرة أخرى");

      for (const file of files) {
        const id = crypto.randomUUID();
        const ext = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
        const objectPath = `${ledgerId}/${userId}/${id}.${ext}`;
        const url = URL.createObjectURL(file);
        const item: EvidenceItem = { id, file, url, objectPath, status: "uploading" };
        setEvidenceItems((previous) => [...previous, item]);

        try {
          const stored = await supabase.storage.from("p2p-order-evidence").upload(objectPath, file, {
            contentType: file.type,
            upsert: false,
          });
          if (stored.error) throw stored.error;

          const saved = await (supabase as any).from("work_p2p_order_images").insert({
            id, ledger_id: ledgerId, user_id: userId, object_path: objectPath,
            file_name: file.name.slice(0, 180), content_type: file.type, byte_size: file.size,
          });
          if (saved.error) {
            await supabase.storage.from("p2p-order-evidence").remove([objectPath]);
            throw saved.error;
          }
          setEvidenceItems((previous) => previous.map((entry) => entry.id === id
            ? { ...entry, objectPath, status: "uploaded" }
            : entry));
        } catch (error) {
          const message = error instanceof Error ? error.message : "تعذر رفع الصورة";
          setEvidenceItems((previous) => previous.map((entry) => entry.id === id
            ? { ...entry, status: "error", error: message }
            : entry));
          toast.error(`${file.name}: ${message}`);
        }
      }
      setPhotosSaved(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذر بدء رفع الصور");
    } finally {
      setUploadingPhotos(false);
    }
  };

  const deleteEvidence = async (item: EvidenceItem) => {
    if (item.status === "uploading" || item.status === "deleting") return;
    setEvidenceItems((previous) => previous.map((entry) => entry.id === item.id ? { ...entry, status: "deleting" } : entry));
    try {
      if (!item.recordDeleted) {
        const removedRow = await (supabase as any).from("work_p2p_order_images")
          .delete().eq("id", item.id).eq("user_id", (await supabase.auth.getUser()).data.user?.id);
        if (removedRow.error) throw removedRow.error;
      }
      if (item.objectPath) {
        const removedFile = await supabase.storage.from("p2p-order-evidence").remove([item.objectPath]);
        if (removedFile.error) {
          setEvidenceItems((previous) => previous.map((entry) => entry.id === item.id
            ? { ...entry, status: "error", recordDeleted: true, error: removedFile.error.message }
            : entry));
          throw new Error("تم حذف سجل الصورة، لكن تعذر حذف الملف من التخزين. اضغط X لإعادة المحاولة.");
        }
      }
      URL.revokeObjectURL(item.url);
      setEvidenceItems((previous) => previous.filter((entry) => entry.id !== item.id));
      if (evidenceItems.length === 1) {
        // The last image was deleted: clear the prior upload-success state.
        // The employee must explicitly choose "متابعة بدون صور" to proceed without evidence.
        setPhotosSaved(false);
      }
      toast.success("تم حذف الصورة نهائيًا");
    } catch (error) {
      setEvidenceItems((previous) => previous.map((entry) => entry.id === item.id && entry.status === "deleting"
        ? { ...entry, status: "error", error: error instanceof Error ? error.message : "تعذر حذف الصورة" }
        : entry));
      toast.error(error instanceof Error ? error.message : "تعذر حذف الصورة");
    }
  };

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" onClick={() => openPicker(true)}>ربط</Button>
        </PopoverTrigger>
        <PopoverContent dir="ltr" side="left" align="start" sideOffset={10} className={`w-[min(760px,calc(100vw-24px))] p-0 ${photosOpen ? "max-sm:w-[min(420px,calc(100vw-24px))]" : "max-w-[420px]"}`}>
          <div className={photosOpen ? "flex items-start gap-2 max-sm:flex-col" : "w-full"}>
            <section dir="rtl" className={photosOpen ? "w-[420px] max-w-full shrink-0 overflow-hidden rounded-xl border border-border bg-background" : "w-full"}>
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
              <div className="border-t border-border p-2 text-center text-xs text-muted-foreground">
                {selected.size ? `تم اختيار ${selected.size} شفت` : "حدد الشفت لعرض مربع رفع الصور بجواره"}
              </div>
            </section>

            {photosOpen && (
              <section dir="rtl" className="flex w-[320px] max-w-full shrink-0 flex-col overflow-hidden rounded-xl border border-border bg-background">
                <div className="flex items-center justify-between border-b border-border px-3 py-2">
                  <div>
                    <h2 className="text-xs font-bold">صور الأوردر</h2>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">{selected.size} شفت محدد</p>
                  </div>
                  <Button size="icon" variant="ghost" className="size-7" disabled={uploadingPhotos || busy} onClick={() => setPhotosOpen(false)} aria-label="إغلاق مربع الصور"><X className="size-4" /></Button>
                </div>
                <div className="flex-1 space-y-3 p-3">
                  <label className="flex min-h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-blue-500/50 bg-blue-500/5 px-3 py-4 text-center hover:bg-blue-500/10">
                    <ImagePlus className="size-6 text-blue-400" />
                    <span className="text-xs font-semibold">اختيار صور الأوردر</span>
                    <span className="text-[10px] text-muted-foreground">JPG / PNG / WEBP · حتى 8MB للصورة · 10 صور</span>
                    <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" disabled={uploadingPhotos || evidenceItems.length >= 10} onChange={(event) => { void addEvidenceFiles(event.target.files); event.currentTarget.value = ""; }} />
                  </label>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold">الصور المختارة</span>
                    <span className="text-muted-foreground">{evidenceItems.length} / 10</span>
                  </div>
                  {evidenceItems.length ? (
                    <div className="grid grid-cols-2 gap-2">
                      {evidenceItems.map((item) => (
                        <div key={item.id} className="relative overflow-hidden rounded-lg border border-border bg-muted/20">
                          <img src={item.url} alt={item.file.name} className="h-20 w-full object-cover" />
                          <div className="truncate px-2 py-1 text-[9px] text-muted-foreground">{item.file.name}</div>
                          {item.status === "uploading" && <div className="absolute inset-0 flex items-center justify-center bg-black/55 text-white"><Loader2 className="size-5 animate-spin" /></div>}
                          {item.status === "uploaded" && <span className="absolute bottom-7 right-1 rounded bg-emerald-600/90 px-1.5 py-0.5 text-[9px] text-white">تم الرفع</span>}
                          {item.status === "error" && <span className="absolute bottom-7 right-1 max-w-[90%] truncate rounded bg-red-600/90 px-1.5 py-0.5 text-[9px] text-white">{item.error ?? "فشل الرفع"}</span>}
                          <button type="button" aria-label={`حذف ${item.file.name}`} title="حذف الصورة نهائيًا" disabled={item.status === "uploading" || item.status === "deleting"} onClick={() => void deleteEvidence(item)} className="absolute left-1 top-1 rounded-full bg-black/75 p-1 text-white disabled:opacity-50">
                            {item.status === "deleting" ? <Loader2 className="size-3 animate-spin" /> : <X className="size-3" />}
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : photosSaved ? (
                    <p className="flex items-center justify-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 py-4 text-center text-[11px] text-emerald-500"><CheckCircle2 className="size-4" />تم حفظ الصور بنجاح.</p>
                  ) : <p className="rounded-lg border border-border/60 py-5 text-center text-[11px] text-muted-foreground">لم يتم اختيار صور بعد.</p>}
                </div>
                <div className="space-y-2 border-t border-border p-3">
                  <Button className="w-full" size="sm" disabled={busy || uploadingPhotos || !selected.size || !photosSaved || evidenceItems.some((item) => item.status === "uploading" || item.status === "deleting" || item.status === "error")} onClick={() => void linkSelected()}>
                    {busy && <Loader2 className="ml-2 size-4 animate-spin" />}
                    تأكيد الربط ({selected.size})
                  </Button>
                  <Button variant="outline" size="sm" className="w-full" disabled={uploadingPhotos || busy || evidenceItems.length > 0} onClick={() => setPhotosSaved(true)}>
                    متابعة بدون صور
                  </Button>
                </div>
              </section>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </>
  );
}
