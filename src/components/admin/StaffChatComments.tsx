import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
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
  const viewerInitial = state.members.find((member) => member.id === state.userId)?.name.trim().slice(0, 1) || "؟";
  return <>
    <Button type="button" variant="ghost" className="staff-chat-comment-trigger" aria-label="تعليق على الرسالة" onClick={() => setOpen(true)}>
      <span className="staff-chat-comment-avatar" aria-hidden="true">{viewerInitial}</span>
      <span className="staff-chat-comment-label">تعليق</span>
      <ChevronLeft className="size-4 shrink-0" aria-hidden="true" />
    </Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent dir="rtl" className="admin-theme max-h-[85dvh] w-[calc(100%-32px)] sm:max-w-lg overflow-y-auto rounded-lg">
        <DialogTitle className="text-start">تعليقات الرسالة</DialogTitle>
        <DialogDescription className="whitespace-pre-wrap break-words max-h-24 overflow-y-auto text-start">{message.body.trim() || "رسالة مرفقة"}</DialogDescription>
        {comments.isPending && <p role="status">جاري تحميل التعليقات…</p>}
        {comments.isError && <div><p className="text-destructive">تعذر تحميل التعليقات</p><Button variant="outline" onClick={() => void comments.refetch()}>إعادة المحاولة</Button></div>}
        {installed === false && <p className="text-muted-foreground">التعليقات محتاجة تفعيل حفظها من المالك أولًا.</p>}
        {installed && <section aria-label="قائمة التعليقات" className="space-y-3">
          {!comments.data?.pages.some((page) => page.rows.length) && <p className="text-muted-foreground">مفيش تعليقات لسه؛ اكتب أول تعليق.</p>}
          {comments.data?.pages.flatMap((page) => page.rows).map((comment) => <article key={comment.id} className="rounded-lg bg-muted p-3 min-w-0">
            <p className="text-sm font-semibold break-words">{comment.sender_name}</p>
            <p className="mt-1 text-sm whitespace-pre-wrap break-words">{comment.body}</p>
            <time dateTime={comment.created_at} className="mt-2 block text-xs text-muted-foreground">{formatChatTimestamp(comment.created_at)}</time>
          </article>)}
          {comments.hasNextPage && <Button variant="outline" disabled={comments.isFetchingNextPage} onClick={() => void comments.fetchNextPage()}>تعليقات أكتر</Button>}
        </section>}
        {canSend ? <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); if (body.trim() && !mutation.isPending) mutation.mutate(body); }}>
          <Textarea aria-label="نص التعليق" placeholder="اكتب تعليق على الرسالة…" value={body} onChange={(event) => setBody(event.target.value)} maxLength={2000} disabled={mutation.isPending} />
          <Button type="submit" disabled={!body.trim() || mutation.isPending}>{mutation.isPending && <Loader2 className="size-4 animate-spin" />}إرسال التعليق</Button>
        </form> : installed && <p className="text-sm text-muted-foreground">{state.pending.length ? "أكد قراءة الرسائل الإجبارية الأول عشان تقدر تعلّق." : "الجروب مقفول للتعليقات حاليًا."}</p>}
      </DialogContent>
    </Dialog>
  </>;
}