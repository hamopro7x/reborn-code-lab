import { formatLocaleDateTime, formatChatTimestamp } from "@/lib/format";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { CheckCheck, ChevronDown, Copy, Pencil, Trash2, Download, Loader2, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { StaffChatVoice } from "@/components/admin/StaffChatVoice";
import { StaffChatImageViewer } from "@/components/admin/StaffChatImageViewer";
import { StaffChatComments } from "@/components/admin/StaffChatComments";
import { getChatReceipts } from "@/lib/chat.functions";
import { canAcknowledgeChatMessage, canEditChatMessage, chatLinks, mentionsAllChatEmployees, type ChatMessage, type ChatState } from "@/lib/chat-rules";
import { chatImageAttachments, viewerIndex } from "@/lib/chat-viewer";

export type ChatAction = (action: "edit" | "delete" | "hide" | "vote" | "ack" | "seen" | "state" | "send", payload: Record<string, unknown>) => Promise<void>;
export function StaffChatMessage({ message, state, act, forced = false, commentsOpen, commentTargetId, onCommentsOpenChange }: {
  message: ChatMessage; state: ChatState; act: ChatAction; forced?: boolean;
  commentsOpen?: boolean; commentTargetId?: string; onCommentsOpenChange?: (open: boolean) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(message.body);
  const [choices, setChoices] = useState<number[]>([]);
  const [showReceipts, setShowReceipts] = useState(false);
  const [busy, setBusy] = useState(false);
  const [viewer, setViewer] = useState<number | null>(null);
  const receiptsFn = useServerFn(getChatReceipts);
  const receipts = useQuery({ queryKey: ["staff-chat-receipts", message.id], queryFn: () => receiptsFn({ data: { id: message.id } }), enabled: showReceipts });
  const run = async (action: Parameters<ChatAction>[0], payload: Record<string, unknown>) => {
    setBusy(true); try { await act(action, payload); } catch { /* The owning chat shows the failure; leave the message unchanged. */ } finally { setBusy(false); }
  };
  const poll = message.poll;
  const voted = message.votes?.some((vote) => vote.user_id === state.userId);
  const outgoing = message.sender_id === state.userId;
  const hasMedia = (message.attachments ?? []).some((attachment) => !!attachment.url && /^(image|video)\//.test(attachment.mime));
  const images = chatImageAttachments(message.attachments ?? []);
  const hasCaption = hasMedia && !!message.body.trim() && !message.deleted_at;
  const voiceOnly = !message.deleted_at && !message.body.trim() && message.attachments?.length === 1 && message.attachments[0]?.mime.startsWith("audio/");
  const messageText = editing ? <div className="my-2 flex gap-2"><Input value={body} onChange={(e) => setBody(e.target.value)} maxLength={10000} aria-label="تعديل الرسالة" />
    <Button disabled={busy} size="sm" onClick={() => void run("edit", { id: message.id, body }).then(() => setEditing(false))}>حفظ</Button>
    <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>إلغاء</Button></div>
    : message.body.trim() && <p className={`${forced ? "mt-2 whitespace-pre-wrap break-words leading-8" : "staff-chat-message-text whitespace-pre-wrap break-words"} ${message.mandatory ? "text-[17px]" : "text-[15px]"}`}>{chatLinks(message.body).map((part, i) => part.url ?
      <a key={i} className="text-primary underline break-all" href={part.url} target="_blank" rel="noopener noreferrer">{part.text}</a> : <span key={i}>{part.text}</span>)}</p>;
  return <article id={`chat-message-${message.id}`} className={forced ? "py-4 min-w-0" : `staff-chat-bubble min-w-0${hasMedia ? " staff-chat-bubble-media" : ""}${images.length ? " staff-chat-bubble-album" : ""}${hasCaption ? " staff-chat-bubble-caption" : ""}${voiceOnly ? " staff-chat-bubble-voice" : ""} ${message.sender_id === state.userId ? "staff-chat-outgoing" : "staff-chat-incoming"}`} dir="rtl">
    {(forced || !outgoing || message.mandatory) && <div className="staff-chat-message-heading flex flex-wrap items-center gap-2 text-sm">
      {(forced || !outgoing) &&
      <span className={forced ? "font-bold" : "staff-chat-sender font-bold text-[13px]"}>{message.sender_name}</span>
      }
      {message.mandatory && <span className="staff-chat-mandatory text-[13px] font-semibold">قراءة مهمة</span>}
    </div>}
    {message.deleted_at ? <p className="mt-2 text-muted-foreground text-[15px]">تم حذف الرسالة لدى الجميع</p> : <>
      {!hasMedia && messageText}
      {message.mentions?.length > 0 && <div className="staff-chat-mention mt-2 flex flex-wrap gap-2 text-xs">{mentionsAllChatEmployees(message.mentions, state.members) ? <span>@الكل</span> : message.mentions.map((id) => <span key={id}>@{state.members.find((m) => m.id === id)?.name ?? "موظف"}</span>)}</div>}
      {images.length > 0 && <div className={`staff-chat-image-album staff-chat-image-album-${Math.min(images.length, 4)}`}>
        {images.slice(0, 4).map((image, index) => <button key={image.id} type="button" className="staff-chat-album-tile" title="فتح الصورة"
          aria-label={index === 3 && images.length > 4 ? `فتح ${image.name} و${images.length - 4} صور إضافية` : `فتح ${image.name}`}
          onClick={() => setViewer(viewerIndex(index, images.length))}>
          <img src={image.url} alt={image.name} loading="lazy" />
          {index === 3 && images.length > 4 && <span className="staff-chat-album-more" dir="ltr">+{images.length - 4}</span>}
        </button>)}
      </div>}
      {(message.attachments ?? []).filter((attachment) => !(attachment.url && attachment.mime.startsWith("image/"))).map((attachment) => {
        const media = !!attachment.url && /^(image|video)\//.test(attachment.mime);
        return <div className={media ? "staff-chat-media" : "mt-3 max-w-lg"} key={attachment.id}>
        {attachment.url && attachment.mime.startsWith("video/") && <video className="max-h-96 max-w-full rounded-[10px]" controls preload="metadata" src={attachment.url} />}
        {attachment.url && attachment.mime.startsWith("audio/") && <StaffChatVoice src={attachment.url} sender={message.sender_name ?? ""} seed={attachment.id} />}
        {attachment.url && !/^(image|video|audio)\//.test(attachment.mime) && <a href={attachment.url} download={attachment.name} target="_blank" rel="noopener noreferrer" className="inline-flex gap-2 items-center text-xs text-primary break-all mt-1"><Download className="size-3 shrink-0" />{attachment.name} · {(attachment.size / 1024 / 1024).toFixed(2)} MB</a>}
      </div>;
      })}
      {hasMedia && <div className="staff-chat-media-caption">{messageText}</div>}
      {poll && <section className="my-3 border-s-2 border-primary ps-3 space-y-2">
        <h3 className="font-semibold text-sm">{poll.question}</h3>
        {poll.options.map((option, index) => {
          const count = (message.votes ?? []).filter((v) => v.choices.includes(index)).length;
          const total = (message.votes ?? []).length;
          return <label key={index} className="flex items-center flex-wrap gap-2 text-sm">
            <input type={poll.multiple ? "checkbox" : "radio"} name={`poll-${message.id}`} disabled={voted || forced || busy} checked={voted ? message.votes.find((v) => v.user_id === state.userId)?.choices.includes(index) : choices.includes(index)}
              onChange={() => setChoices((old) => poll.multiple ? old.includes(index) ? old.filter((i) => i !== index) : [...old, index] : [index])} />
            <span className="break-words">{option}</span><span className="text-muted-foreground text-xs">{count} · {total ? Math.round(count / total * 100) : 0}%</span>
          </label>;
        })}
        <div className="flex items-center gap-3 text-xs text-muted-foreground"><span>{message.votes?.length ?? 0} مشارك</span>
          {!voted && !forced && <Button size="sm" disabled={!choices.length || busy} onClick={() => void run("vote", { id: message.id, choices })}>تصويت</Button>}</div>
        {state.role === "admin" && <details className="text-xs"><summary className="cursor-pointer">أسماء المصوّتين</summary>{(message.votes ?? []).map((vote) => <p className="mt-2" key={vote.user_id}>{vote.name}: {vote.choices.map((i) => poll.options[i]).join("، ")} · {formatLocaleDateTime(vote.voted_at, "ar-EG")}</p>)}</details>}
      </section>}
      {message.edited_at && <p className="mt-2 text-xs text-muted-foreground">تم التعديل</p>}
      {!forced && canAcknowledgeChatMessage(message, state) && <Button className="mt-3" size="sm" disabled={busy} onClick={() => void run("ack", { id: message.id })}><CheckCheck className="size-4" />{busy ? "جاري تأكيد القراءة…" : "تمت القراءة"}</Button>}
      {!forced && <div className="staff-chat-message-actions">
        <DropdownMenu dir="rtl"><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="size-6" title="خيارات الرسالة" aria-label="خيارات الرسالة" disabled={busy}>{busy ? <Loader2 className="size-3 animate-spin" /> : <ChevronDown className="size-3.5" />}</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => void navigator.clipboard.writeText(message.body)}><Copy />نسخ</DropdownMenuItem>
            {canEditChatMessage(message.sender_id, state.userId, message.created_at, Date.now()) && <DropdownMenuItem onSelect={() => { setBody(message.body); setEditing(true); }}><Pencil />تعديل الرسالة</DropdownMenuItem>}
            {state.owner && <><DropdownMenuItem onSelect={() => void run("hide", { id: message.id })}><Trash2 />حذف لديّ</DropdownMenuItem><DropdownMenuItem className="text-destructive" onSelect={() => { if (window.confirm("حذف الرسالة لدى الجميع؟")) void run("delete", { id: message.id }); }}><Trash2 />حذف لدى الجميع</DropdownMenuItem></>}
            {state.role === "admin" && message.mandatory && <DropdownMenuItem onSelect={() => setShowReceipts(true)}><Info />معلومات الرسالة</DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>}
      <Dialog open={showReceipts} onOpenChange={setShowReceipts}>
        <DialogContent dir="rtl" className="admin-theme max-h-[85dvh] w-[calc(100%-32px)] overflow-y-auto rounded-lg">
          <DialogTitle className="px-6 text-start">معلومات الرسالة</DialogTitle>
          <DialogDescription className="sr-only">تأكيدات قراءة الرسالة وأوقاتها</DialogDescription>
          <div className="border-b pb-3 text-sm text-muted-foreground whitespace-pre-wrap break-words max-h-28 overflow-y-auto">{message.body.trim() || "رسالة مرفقة"}</div>
          {receipts.isLoading ? <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />جاري التحميل…</div>
            : receipts.isError ? <div className="space-y-3"><p className="text-sm text-destructive">تعذر تحميل معلومات الرسالة</p><Button variant="outline" size="sm" onClick={() => void receipts.refetch()}>إعادة المحاولة</Button></div>
            : <div className="space-y-5">
              <section>
                <h3 className="flex items-center gap-2 text-sm font-semibold"><CheckCheck className="size-4 text-primary" />قُرئت بواسطة</h3>
                {(receipts.data ?? []).some((receipt) => receipt.read_at) ? (receipts.data ?? []).filter((receipt) => receipt.read_at).map((receipt) => <div key={receipt.user_id} className="flex items-center gap-3 border-b py-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold">{(state.members.find((member) => member.id === receipt.user_id)?.name ?? "موظف").slice(0, 1)}</span>
                  <div className="min-w-0"><p className="break-words text-sm font-medium">{state.members.find((member) => member.id === receipt.user_id)?.name ?? "موظف"}</p><p className="mt-1 text-xs text-muted-foreground">{receipt.read_at && formatLocaleDateTime(receipt.read_at, "ar-EG")}</p></div>
                </div>) : <p className="mt-3 text-sm text-muted-foreground">محدش أكّد القراءة لسه</p>}
              </section>
              {(receipts.data ?? []).some((receipt) => !receipt.read_at) && <section>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-muted-foreground"><CheckCheck className="size-4" />لم يؤكد القراءة</h3>
                {(receipts.data ?? []).filter((receipt) => !receipt.read_at).map((receipt) => <p key={receipt.user_id} className="border-b py-3 text-sm">{state.members.find((member) => member.id === receipt.user_id)?.name ?? "موظف"}</p>)}
              </section>}
            </div>}
        </DialogContent>
      </Dialog>
    </>}
    {!forced && !message.deleted_at && <StaffChatComments message={message} state={state} open={commentsOpen} targetId={commentTargetId} onOpenChange={onCommentsOpenChange} />}
    <span className={forced ? "mt-1 flex justify-end text-muted-foreground text-xs" : "staff-chat-message-meta text-muted-foreground"} dir="ltr">
      {!forced && !message.deleted_at && message.has_employee_comment && <span className="staff-chat-comment-dot" role="img" aria-label="يوجد تعليق من موظف" />}
      <time className="min-w-0 whitespace-normal" dir="ltr" dateTime={message.created_at} title={formatChatTimestamp(message.created_at)}>{formatChatTimestamp(message.created_at)}</time>
    </span>
    {viewer !== null && viewer >= 0 && <StaffChatImageViewer images={images} index={viewer} caption={message.body} sender={outgoing ? "أنت" : message.sender_name} createdAt={message.created_at} onClose={() => setViewer(null)} />}
  </article>;
}