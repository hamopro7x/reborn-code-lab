import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { chatRpc, chatUpload, commentAttachmentUrls } from "./chat.server";
import type { ChatAttachment } from "./chat-rules";
import { commentSendSchema, type ChatComment } from "./chat-comment-rules";

export type { ChatComment } from "./chat-comment-rules";
export const getChatComments = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ messageId: z.string().uuid(), id: z.string().uuid().optional(), after: z.object({ date: z.string().datetime({ offset: true }), id: z.string().uuid() }).optional() }).parse(input))
  .handler(async ({ context, data }) => {
    const args = { p_message: data.messageId, p_after: data.after?.date ?? null, p_after_id: data.after?.id ?? null };
    let result = await context.supabase.rpc("staff_chat_comments_read_v2" as never, {
      ...args, p_id: data.id ?? null,
    } as never);
    if ((result.error?.code === "PGRST202" || result.error?.code === "42883") && !data.id) {
      result = await context.supabase.rpc("staff_chat_comments_read" as never, args as never);
    }
    const { data: rows, error } = result;
    if (error) throw new Error("تعذر تحميل التعليقات؛ حاول مرة أخرى");
    const comments = await commentAttachmentUrls((rows as unknown as ChatComment[]).slice(0, 50));
    return { rows: comments, hasMore: (rows as unknown as ChatComment[]).length > 50 };
  });

export const sendChatComment = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input) => commentSendSchema.parse(input))
  .handler(async ({ context, data }) => {
    const args = { p_message: data.messageId, p_body: data.body, p_attachments: data.attachments };
    const result = await context.supabase.rpc("staff_chat_comment_send_v2" as never, {
      ...args, p_mentions: data.mentions, p_everyone: data.everyone, p_mandatory: data.mandatory, p_mandatory_mentions: data.mandatoryMentions,
    } as never);
    if (result.error?.code === "PGRST202" || result.error?.code === "42883") {
      if (data.mandatory || data.everyone || data.mentions.length || data.mandatoryMentions.length) throw new Error("تحديث إعدادات التعليقات غير متاح؛ التعليق لم يُرسل");
      return chatRpc(context.supabase, "staff_chat_comment_send", args);
    }
    if (result.error) throw new Error(result.error.message ?? "تعذر إرسال التعليق");
    return result.data;
  });

export const acknowledgeChatComment = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ messageId: z.string().uuid(), id: z.string().uuid() }).parse(input))
  .handler(({ context, data }) => chatRpc(context.supabase, "staff_chat_comment_ack", { p_message: data.messageId, p_comment: data.id, p_ack: true }));

export const markChatCommentSeen = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ messageId: z.string().uuid(), id: z.string().uuid() }).parse(input))
  .handler(({ context, data }) => chatRpc(context.supabase, "staff_chat_comment_ack", { p_message: data.messageId, p_comment: data.id, p_ack: false }));

export const uploadChatCommentFile = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((input) => {
    if (!(input instanceof FormData)) throw new Error("ملف غير صالح");
    const file = input.get("file");
    if (!(file instanceof File)) throw new Error("اختر ملفًا");
    return file;
  }).handler(({ context, data }) => chatUpload(context.supabase, context.userId, data, "comment"));
