import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Loader2, MessageCircleMore, Send, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import chatWallpaper from "@/assets/staff-chat-original-wallpaper.png.asset.json";
import headerMark from "@/assets/mg-metallic-logo-3d.png";
import { getChatComments, sendChatComment } from "@/lib/chat-comments.functions";
import type { ChatMessage, ChatState } from "@/lib/chat-rules";
import { formatChatTimestamp } from "@/lib/format";
import { livePoll } from "@/lib/live-poll";

export function StaffChatComments({ message, state }: { message: ChatMessage; state: ChatState }) {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const read = useServerFn(getChatComments);
  const send = useServerFn(sendChatComment);
  const qc = useQueryClient();
  const queryKey = ["staff-chat-comments", message.id];
  const comments = useInfiniteQuery({
    queryKey, enabled: open && !message.deleted_at,
    initialPageParam: undefined as { date: string; id: string } | undefined,
    queryFn: ({ pageParam }) => read({ data: { messageId: message.id, ...(pageParam ? { after: pageParam } : {}) } }),
    getNextPageParam: (page) => { const last = page.rows.at(-1); return page.hasMore && last ? { date: last.created_at, id: last.id } : undefined; },
    refetchInterval: livePoll(5000),
  });
  const mutation = useMutation({
    mutationFn: (text: string) => send({ data: { messageId: message.id, body: text } }),
    onSuccess: async () => { setBody(""); await qc.invalidateQueries({ queryKey }); },
    onError: (error) => toast.error(error instanceof Error ? error.message : "تعذر إرسال التعليق"),
  });
  const installed = comments.data?.pages[0]?.installed;
  const canSend = installed && state.enabled && (state.open || state.role === "admin") && !state.pending.length && !message.deleted_at;
  const admin = state.role === "admin";
  const senderIsAdmin = state.members.find((member) => member.id === message.sender_id)?.role === "admin";
  const viewerInitial = state.members.find((member) => member.id === state.userId)?.name.trim().slice(0, 1) || "؟";
  const label = admin ? "التعليقات" : "كتابة تعليق";
  const rows = comments.data?.pages.flatMap((page) => page.rows) ?? [];
  const submit = () => { if (body.trim() && !mutation.isPending) mutation.mutate(body); };
  return <>
    <Button type="button" variant="ghost" className={`staff-chat-comment-trigger${admin ? "" : " is-employee"}${admin && senderIsAdmin ? " is-plain" : ""}`} aria-label={admin ? "تعليقات الرسالة" : "كتابة تعليق على الرسالة"} onClick={() => setOpen(true)}>
      {admin ? !senderIsAdmin && <span className="staff-chat-comment-avatar" aria-hidden="true">{viewerInitial}</span>
        : <MessageCircleMore className="size-5 shrink-0" aria-hidden="true" />}
      <span className="staff-chat-comment-label">{label}</span>
      {admin ? <ChevronLeft className="size-4 shrink-0" aria-hidden="true" /> : <ChevronRight className="size-4 shrink-0" aria-hidden="true" />}
    </Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent dir="rtl" className="staff-chat-comments-dialog">
        <div className="staff-chat staff-chat-comments-window min-w-0">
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
              {comments.isPending && <p role="status" className="text-sm text-muted-foreground">جاري تحميل التعليقات…</p>}
              {comments.isError && <div className="space-y-2"><p className="text-sm text-destructive">تعذر تحميل التعليقات</p><Button variant="outline" size="sm" onClick={() => void comments.refetch()}>إعادة المحاولة</Button></div>}
              {installed === false && <p className="text-sm text-muted-foreground">التعليقات محتاجة تفعيل حفظها من المالك أولًا.</p>}
              {rows.map((comment) => <article key={comment.id} dir="rtl" className={`staff-chat-bubble min-w-0 ${comment.sender_id === state.userId ? "staff-chat-outgoing" : "staff-chat-incoming"}`}>
                {comment.sender_id !== state.userId && <p className="staff-chat-message-heading staff-chat-sender text-[13px] font-bold break-words">{comment.sender_name}</p>}
                <p className="staff-chat-message-text whitespace-pre-wrap break-words text-[15px]">{comment.body}</p>
                <span className="staff-chat-message-meta text-muted-foreground" dir="ltr"><time dateTime={comment.created_at}>{formatChatTimestamp(comment.created_at)}</time></span>
              </article>)}
              {comments.hasNextPage && <Button variant="ghost" size="sm" disabled={comments.isFetchingNextPage} onClick={() => void comments.fetchNextPage()}>تعليقات أكتر</Button>}
            </section>
          </div>
          <section className="staff-chat-composer shrink-0 px-3 pt-2 pb-3">
            {canSend ? <form className="staff-chat-inputbar flex items-end gap-1 px-2 py-1.5" onSubmit={(event) => { event.preventDefault(); submit(); }}>
              <Textarea aria-label="نص التعليق" placeholder="اكتب تعليق…" value={body} onChange={(event) => setBody(event.target.value)} maxLength={2000} disabled={mutation.isPending} className="staff-chat-textarea min-w-0 flex-1"
                onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); submit(); } }} />
              <Button type="submit" size="icon" className="staff-chat-send shrink-0" title="إرسال التعليق" aria-label="إرسال التعليق" disabled={!body.trim() || mutation.isPending}>{mutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}</Button>
            </form> : installed && <p className="text-sm text-muted-foreground">{state.pending.length ? "أكد قراءة الرسائل الإجبارية الأول عشان تقدر تعلّق." : "الجروب مقفول للتعليقات حاليًا."}</p>}
          </section>
        </div>
      </DialogContent>
    </Dialog>
  </>;
}
