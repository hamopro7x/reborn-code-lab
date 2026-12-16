import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { chatRpc } from "./chat.server";

export type ChatComment = { id: string; message_id: string; sender_id: string; sender_name: string; body: string; created_at: string };
export const getChatComments = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ messageId: z.string().uuid(), after: z.object({ date: z.string().datetime({ offset: true }), id: z.string().uuid() }).optional() }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: rows, error } = await context.supabase.rpc("staff_chat_comments_read" as never, {
      p_message: data.messageId, p_after: data.after?.date ?? null, p_after_id: data.after?.id ?? null,
    } as never);
    if (error?.code === "PGRST202" || error?.code === "42883") return { installed: false, rows: [] as ChatComment[], hasMore: false };
    if (error) throw new Error("تعذر تحميل التعليقات؛ حاول مرة أخرى");
    const comments = rows as unknown as ChatComment[];
    return { installed: true, rows: comments.slice(0, 50), hasMore: comments.length > 50 };
  });

export const sendChatComment = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ messageId: z.string().uuid(), body: z.string().trim().min(1).max(2000) }).parse(input))
  .handler(({ context, data }) => chatRpc(context.supabase, "staff_chat_comment_send", { p_message: data.messageId, p_body: data.body }));