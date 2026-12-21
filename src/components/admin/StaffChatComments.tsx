import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCheck, ChevronLeft, ChevronRight, Download, FileText, Headphones, Images, Loader2, MessageCircleMore, Mic, Paperclip, Pause, Play, Send, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import chatWallpaper from "@/assets/staff-chat-original-wallpaper.png.asset.json";
import headerMark from "@/assets/mg-metallic-logo-3d.png";
import { acknowledgeChatComment, getChatComments, markChatCommentSeen, sendChatComment, uploadChatCommentFile } from "@/lib/chat-comments.functions";
import { emptyCommentTargets, mergeChatComments, type ChatComment } from "@/lib/chat-comment-rules";
import { CHAT_MAX_BYTES, mentionsAllChatEmployees, type ChatAttachment, type ChatMessage, type ChatState } from "@/lib/chat-rules";
import { chatImageAttachments, viewerIndex } from "@/lib/chat-viewer";
import { formatChatTimestamp } from "@/lib/format";
import { livePoll } from "@/lib/live-poll";
import { useVoiceRecorder } from "@/hooks/use-voice-recorder";
import { StaffChatRecWave } from "@/components/admin/StaffChatRecWave";
import { StaffChatImageViewer } from "./StaffChatImageViewer";
import { StaffChatMediaPreview } from "./StaffChatMediaPreview";
import { StaffChatVoice } from "./StaffChatVoice";
import { StaffChatCommentOptions, StaffChatCommentOptionsMenu } from "./StaffChatCommentOptions";

export function StaffChatComments({ message, state, open: controlledOpen, targetId, onOpenChange }: {
  message: ChatMessage; state: ChatState; open?: boolean; targetId?: string; onOpenChange?: (open: boolean) => void;
}) {
  const [localOpen, setLocalOpen] = useState(false);
  const open = controlledOpen ?? localOpen;
  const setOpen = onOpenChange ?? setLocalOpen;
  const admin = state.role === "admin";
  const senderIsAdmin = state.members.find((member) => member.id === message.sender_id)?.role === "admin";
  const viewerInitial = state.members.find((member) => member.id === state.userId)?.name.trim().slice(0, 1) || "؟";
  return <>
    <Button type="button" variant="ghost" className={`staff-chat-comment-trigger${admin ? "" : " is-employee"}${admin && senderIsAdmin ? " is-plain" : ""}`} aria-label={admin ? "تعليقات الرسالة" : "كتابة تعليق على الرسالة"} onClick={() => setOpen(true)}>
      {admin ? !senderIsAdmin && <span className="staff-chat-comment-avatar" aria-hidden="true">{viewerInitial}</span>
        : <MessageCircleMore className="size-5 shrink-0" aria-hidden="true" />}
      <span className="staff-chat-comment-label">{admin ? "التعليقات" : "كتابة تعليق"}</span>
      {admin ? <ChevronLeft className="size-4 shrink-0" aria-hidden="true" /> : <ChevronRight className="size-4 shrink-0" aria-hidden="true" />}
    </Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent dir="rtl" className="staff-chat-comments-dialog">
        <CommentsWindow message={message} state={state} targetId={targetId} />
      </DialogContent>
    </Dialog>
  </>;
}

function CommentBubble({ comment, mine, state, onAcknowledge, acknowledging }: { comment: ChatComment; mine: boolean; state: ChatState; onAcknowledge: () => void; acknowledging: boolean }) {
  const [viewer, setViewer] = useState<number | null>(null);
  const attachments = comment.attachments ?? [];
  const images = chatImageAttachments(attachments);
  const hasMedia = attachments.some((attachment) => !!attachment.url && /^(image|video)\//.test(attachment.mime));
  const voiceOnly = !comment.body.trim() && attachments.length === 1 && attachments[0]?.mime.startsWith("audio/");
  const text = comment.body.trim() && <p className="staff-chat-message-text whitespace-pre-wrap break-words text-[15px]">{comment.body}</p>;
  return <article dir="rtl" className={`staff-chat-bubble min-w-0${hasMedia ? " staff-chat-bubble-media" : ""}${hasMedia && comment.body.trim() ? " staff-chat-bubble-caption" : ""}${voiceOnly ? " staff-chat-bubble-voice" : ""} ${mine ? "staff-chat-outgoing" : "staff-chat-incoming"}`}>
    {!mine && <p className="staff-chat-message-heading staff-chat-sender text-[13px] font-bold break-words">{comment.sender_name}</p>}
    {comment.mandatory && <p className="staff-chat-mandatory text-[13px] font-semibold">قراءة مهمة</p>}
    {!!comment.mentions?.length && <div className="staff-chat-mention flex flex-wrap gap-2 text-xs">{mentionsAllChatEmployees(comment.mentions, state.members) ? <span>@الكل</span> : comment.mentions.map((id) => <span key={id}>@{state.members.find((member) => member.id === id)?.name ?? "موظف"}</span>)}</div>}
    {!hasMedia && text}
    {attachments.map((attachment) => {
      const media = !!attachment.url && /^(image|video)\//.test(attachment.mime);
      return <div className={media ? "staff-chat-media" : "mt-3 max-w-lg"} key={attachment.id}>
        {attachment.url && attachment.mime.startsWith("image/") && <button type="button" className="staff-chat-media-open" title="فتح الصورة" aria-label={`فتح ${attachment.name}`}
          onClick={() => setViewer(viewerIndex(images.findIndex((image) => image.id === attachment.id), images.length))}>
          <img className="max-h-96 max-w-full rounded-[10px] object-contain" src={attachment.url} alt={attachment.name} loading="lazy" />
        </button>}
        {attachment.url && attachment.mime.startsWith("video/") && <video className="max-h-96 max-w-full rounded-[10px]" controls preload="metadata" src={attachment.url} />}
        {attachment.url && attachment.mime.startsWith("audio/") && <StaffChatVoice src={attachment.url} sender={comment.sender_name} seed={attachment.id} />}
        {attachment.url && !/^(image|video|audio)\//.test(attachment.mime) && <a href={attachment.url} download={attachment.name} target="_blank" rel="noopener noreferrer" className="inline-flex gap-2 items-center text-xs text-primary break-all mt-1"><Download className="size-3 shrink-0" />{attachment.name} · {(attachment.size / 1024 / 1024).toFixed(2)} MB</a>}
      </div>;
    })}
    {hasMedia && text && <div className="staff-chat-media-caption">{text}</div>}
    {state.role === "employee" && comment.requires_ack && <Button type="button" size="sm" className="mt-3" aria-label="تأكيد قراءة التعليق" disabled={acknowledging} onClick={onAcknowledge}><CheckCheck className="size-4" />{acknowledging ? "جاري تأكيد القراءة…" : "تمت القراءة"}</Button>}
    <span className="staff-chat-message-meta text-muted-foreground" dir="ltr"><time dateTime={comment.created_at}>{formatChatTimestamp(comment.created_at)}</time></span>
    {viewer !== null && viewer >= 0 && <StaffChatImageViewer images={images} index={viewer} caption={comment.body} sender={mine ? "أنت" : comment.sender_name} createdAt={comment.created_at} onClose={() => setViewer(null)} />}
  </article>;
}

function CommentsWindow({ message, state, targetId: selectedTarget }: { message: ChatMessage; state: ChatState; targetId?: string }) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [targets, setTargets] = useState(emptyCommentTargets);
  const [selection, setSelection] = useState<File[]>([]);
  const [previewOpen, setPreviewOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const read = useServerFn(getChatComments);
  const sendFn = useServerFn(sendChatComment);
  const uploadFn = useServerFn(uploadChatCommentFile);
  const ackFn = useServerFn(acknowledgeChatComment);
  const seenFn = useServerFn(markChatCommentSeen);
  const qc = useQueryClient();
  const queryKey = ["staff-chat-comments", message.id];
  const comments = useInfiniteQuery({
    queryKey, enabled: !message.deleted_at,
    initialPageParam: undefined as { date: string; id: string } | undefined,
    queryFn: ({ pageParam }) => read({ data: { messageId: message.id, ...(pageParam ? { after: pageParam } : {}) } }),
    getNextPageParam: (page) => { const last = page.rows.at(-1); return page.hasMore && last ? { date: last.created_at, id: last.id } : undefined; },
    refetchInterval: livePoll(5000),
  });
  const [targetId, setTargetId] = useState(selectedTarget);
  useEffect(() => { if (selectedTarget) setTargetId(selectedTarget); }, [selectedTarget]);
  const targeted = useQuery({ queryKey: [...queryKey, "target", targetId], enabled: !!targetId,
    queryFn: () => read({ data: { messageId: message.id, id: targetId! } }), refetchInterval: livePoll(5000) });
  const rows = mergeChatComments(comments.data?.pages.flatMap((page) => page.rows) ?? [], targeted.data?.rows);
  const refresh = async () => {
    await Promise.all([qc.invalidateQueries({ queryKey }), qc.invalidateQueries({ queryKey: ["staff-chat-state"] }), qc.invalidateQueries({ queryKey: ["staff-chat-messages"] })]);
  };
  const acknowledge = useMutation({ mutationFn: (variables: { data: { messageId: string; id: string } }) => ackFn(variables), onSuccess: refresh,
    onError: (error) => toast.error(error instanceof Error ? error.message : "تعذر تأكيد قراءة التعليق") });
  const markedSeen = useRef(new Set<string>());
  const seen = useMutation({ mutationFn: (variables: { data: { messageId: string; id: string } }) => seenFn(variables), onSuccess: () => qc.invalidateQueries({ queryKey: ["staff-chat-state"] }),
    onError: (_error, variables) => { markedSeen.current.delete(variables.data.id); } });
  useEffect(() => {
    if (previewOpen || document.visibilityState !== "visible") return;
    for (const row of rows) if (row.unseen && !markedSeen.current.has(row.id)) {
      markedSeen.current.add(row.id); seen.mutate({ data: { messageId: message.id, id: row.id } });
    }
  }, [previewOpen, rows.map((row) => `${row.id}:${row.unseen}`).join("|")]);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [rows.length]);
  // The input shows straight away; the server still checks every send.
  const canSend = state.enabled && !state.pending.length && !message.deleted_at;
  const upload = (file: File) => { const form = new FormData(); form.set("file", file); return uploadFn({ data: form }); };
  const sendMutation = useMutation({ mutationFn: sendFn, onSuccess: async () => { setTargets(emptyCommentTargets()); await refresh(); } });
  const send = async (text: string, attachments: ChatAttachment[] = []) => {
    if (targets.mandatory && !targets.mandatoryMentions.length) { toast.error("اختار الموظفين المطلوب منهم القراءة الإجبارية"); return false; }
    setBusy(true);
    try {
      await sendMutation.mutateAsync({ data: { messageId: message.id, body: text, attachments: attachments.map((attachment) => attachment.id), ...targets } });
      return true;
    } catch (error) { toast.error(error instanceof Error ? error.message : "تعذر إرسال التعليق"); return false; }
    finally { setBusy(false); }
  };
  const submit = async () => { const text = body; if (!text.trim() || busy) return; setBody(""); if (!await send(text)) setBody((current) => current || text); };
  const voice = useVoiceRecorder((file) => {
    if (!file.size || file.size > CHAT_MAX_BYTES) { toast.error("التسجيل فارغ أو حجمه أكبر من 25 ميجابايت"); return; }
    setBusy(true);
    void upload(file).then(async (attachment) => {
      if (!await send("", [attachment])) { setSelection([file]); setPreviewOpen(true); }
    }, (error) => { toast.error(error instanceof Error ? error.message : "فشل إرسال التسجيل"); setSelection([file]); setPreviewOpen(true); }).finally(() => setBusy(false));
  }, (text) => toast.error(text));
  const choose = (accept: string) => { const input = fileInput.current; if (!input) return; input.accept = accept; input.click(); };
  return <div className="staff-chat staff-chat-comments-window min-w-0">
    <input ref={fileInput} type="file" multiple className="hidden" aria-label="رفع مرفقات للتعليق" onChange={(event) => {
      const selected = Array.from(event.target.files ?? []); event.target.value = "";
      if (!selected.length) return;
      if (selected.some((file) => !file.size || file.size > CHAT_MAX_BYTES)) { toast.error("الحد الأقصى 25 ميجابايت للمرفق"); return; }
      setSelection(selected); setPreviewOpen(true);
    }} />
    {previewOpen && <StaffChatMediaPreview selected={selection} caption={body} onCaption={(value) => setBody(value.slice(0, 2000))} onClose={() => { setPreviewOpen(false); setSelection([]); }}
      sendOptions={(uploading) => <StaffChatCommentOptionsMenu state={state} value={targets} onChange={setTargets} disabled={busy || uploading} />}
      onAdd={() => fileInput.current?.click()} onUpload={upload} onSend={async (attachments, caption) => { const sent = await send(caption, attachments); if (sent) setBody(""); return sent; }} />}
    <img src={new URL(chatWallpaper.url, "https://id-preview--335637d3-bc9b-407f-9e44-b28bda5c78dc.lovable.app").href} alt="" aria-hidden="true" className="staff-chat-wallpaper" />
    <header className="staff-chat-header grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2">
      <span className="staff-chat-avatar flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full"><img src={headerMark} alt="" aria-hidden="true" className="staff-chat-avatar-logo" /></span>
      <div className="min-w-0">
        <DialogTitle className="text-start text-base font-bold">التعليقات</DialogTitle>
        <DialogDescription className="mt-1 truncate text-start text-xs">{message.body.trim() || "رسالة مرفقة"}</DialogDescription>
      </div>
      <DialogClose asChild><Button type="button" variant="ghost" size="icon" className="shrink-0 rounded-full" aria-label="إغلاق التعليقات"><X className="size-5" /></Button></DialogClose>
    </header>
    <div className="staff-chat-transcript relative min-h-0 flex-1 overflow-y-auto px-4 py-5">
      <section aria-label="قائمة التعليقات" className="relative flex min-h-full flex-col justify-end">
        {comments.isError && !rows.length && <div className="space-y-2"><p className="text-sm text-destructive">تعذر تحميل التعليقات</p><Button variant="outline" size="sm" onClick={() => void comments.refetch()}>إعادة المحاولة</Button></div>}
        {targeted.isError && <p role="alert" className="text-sm text-destructive">تعذر فتح التعليق المحدد؛ حاول مرة أخرى.</p>}
        {rows.map((comment) => <CommentBubble key={comment.id} comment={comment} mine={comment.sender_id === state.userId} state={state}
          acknowledging={acknowledge.isPending && acknowledge.variables?.data.id === comment.id} onAcknowledge={() => acknowledge.mutate({ data: { messageId: message.id, id: comment.id } })} />)}
        {comments.hasNextPage && <Button variant="ghost" size="sm" disabled={comments.isFetchingNextPage} onClick={() => void comments.fetchNextPage()}>تعليقات أكتر</Button>}
        <div ref={end} className="h-px shrink-0" />
      </section>
    </div>
    <section className="staff-chat-composer shrink-0 px-3 pt-2 pb-3">
      {!canSend ? <p className="text-sm text-muted-foreground">{state.pending.length ? "أكد قراءة الرسائل الإجبارية الأول عشان تقدر تعلّق." : "التعليق مش متاح على الرسالة دي."}</p>
      : voice.recording ? <div className="staff-chat-inputbar staff-chat-recordbar flex items-center gap-2 px-2 py-1.5" aria-live="polite">
        <span className={`staff-chat-rec-dot ${voice.paused ? "is-paused" : ""}`} aria-hidden="true" />
        <span className="tabular-nums text-sm" dir="ltr">{Math.floor(voice.seconds / 60)}:{String(voice.seconds % 60).padStart(2, "0")}</span>
        <StaffChatRecWave source={voice.getStream} paused={voice.paused} />
        <StaffChatCommentOptionsMenu state={state} value={targets} onChange={setTargets} disabled={busy} compact />
        <Button type="button" size="icon" variant="ghost" className="shrink-0 rounded-full" title="حذف التسجيل" aria-label="حذف التسجيل" onClick={voice.cancel}><Trash2 className="size-5" /></Button>
        <Button type="button" size="icon" variant="ghost" className="shrink-0 rounded-full text-destructive" title={voice.paused ? "استكمال" : "إيقاف مؤقت"} aria-label={voice.paused ? "استكمال التسجيل" : "إيقاف التسجيل مؤقتًا"} onClick={voice.togglePause}>{voice.paused ? <Play className="size-5" /> : <Pause className="size-5" />}</Button>
        <Button type="button" size="icon" className="staff-chat-send shrink-0 rounded-full" title="إرسال التسجيل" aria-label="إرسال التسجيل" disabled={busy} onClick={() => {
          if (targets.mandatory && !targets.mandatoryMentions.length) { toast.error("اختار الموظفين المطلوب منهم القراءة الإجبارية"); return; }
          voice.send();
        }}><Send className="size-4" /></Button>
      </div>
      : <form className="staff-chat-inputbar flex items-end gap-1 px-2 py-1.5" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <DropdownMenu dir="rtl">
          <DropdownMenuTrigger asChild><Button type="button" size="icon" variant="ghost" className="shrink-0 rounded-full" title="المرفقات" aria-label="إرفاق ملف بالتعليق" disabled={busy}><Paperclip className="size-5" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" sideOffset={10} collisionPadding={12} className="staff-chat-attachment-menu w-56 max-w-[calc(100vw-24px)] p-1.5" aria-label="المرفقات">
            <DropdownMenuItem className="staff-chat-attachment-item" onSelect={() => choose("")}><FileText className="staff-chat-document-icon" /><span>مستند</span></DropdownMenuItem>
            <DropdownMenuItem className="staff-chat-attachment-item" onSelect={() => choose("image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm,video/quicktime")}><Images className="staff-chat-media-icon" /><span>الصور ومقاطع الفيديو</span></DropdownMenuItem>
            <DropdownMenuItem className="staff-chat-attachment-item" onSelect={() => choose("audio/webm,audio/mpeg,audio/wav,audio/x-wav,audio/ogg,audio/mp4,audio/x-m4a")}><Headphones className="staff-chat-audio-icon" /><span>مقطع صوتي</span></DropdownMenuItem>
            <StaffChatCommentOptions state={state} value={targets} onChange={setTargets} disabled={busy} />
          </DropdownMenuContent>
        </DropdownMenu>
        <Textarea aria-label="نص التعليق" placeholder="اكتب تعليق…" value={body} onChange={(event) => setBody(event.target.value)} maxLength={2000} className="staff-chat-textarea min-w-0 flex-1"
          onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void submit(); } }} />
        <Button type="button" size="icon" variant="ghost" className="shrink-0" title="تسجيل صوتي" aria-label="تسجيل صوتي" disabled={busy} onClick={() => void voice.start()}><Mic className="size-5" /></Button>
        <Button type="submit" size="icon" className="staff-chat-send shrink-0" title="إرسال التعليق" aria-label="إرسال التعليق" disabled={!body.trim() || busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}</Button>
      </form>}
      {canSend && (targets.everyone || targets.mentions.length > 0 || targets.mandatory) && <p className="mt-2 text-xs text-muted-foreground" aria-live="polite">
        {targets.everyone ? "منشن للجميع" : targets.mentions.length ? `منشن: ${targets.mentions.map((id) => state.members.find((member) => member.id === id)?.name ?? "موظف").join("، ")}` : ""}
        {targets.mandatory && ` · قراءة إجبارية: ${targets.mandatoryMentions.length} موظف`}
      </p>}
    </section>
  </div>;
}
