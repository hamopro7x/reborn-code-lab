import { z } from "zod";
import type { ChatAttachment, ChatMessage, ChatState } from "./chat-rules";

export type ChatComment = {
  id: string; message_id: string; sender_id: string; sender_name: string; body: string; created_at: string;
  attachments?: ChatAttachment[]; mentions?: string[]; mandatory?: boolean; mandatory_mentions?: string[];
  requires_ack?: boolean; unseen?: boolean;
};
export type CommentTargets = { mentions: string[]; everyone: boolean; mandatory: boolean; mandatoryMentions: string[] };
export const emptyCommentTargets = (): CommentTargets => ({ mentions: [], everyone: false, mandatory: false, mandatoryMentions: [] });
export const commentSendSchema = z.object({
  messageId: z.string().uuid(), body: z.string().trim().max(2000), attachments: z.array(z.string().uuid()).max(10).default([]),
  mentions: z.array(z.string().uuid()).max(100).default([]), everyone: z.boolean().default(false),
  mandatory: z.boolean().default(false), mandatoryMentions: z.array(z.string().uuid()).max(100).default([]),
}).refine((value) => value.body.length > 0 || value.attachments.length > 0, "اكتب تعليق أو أرفق ملف")
  .refine((value) => !value.mandatory || value.mandatoryMentions.length > 0, "اختار الموظفين المطلوب منهم القراءة الإجبارية")
  .refine((value) => value.mandatory || value.mandatoryMentions.length === 0, "فعّل القراءة الإجبارية أولًا");

/** Targeted mandatory/mention comments may be outside the first page; show them once in chronological order. */
export function mergeChatComments(rows: ChatComment[], targeted: ChatComment[] = []) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  for (const row of targeted) byId.set(row.id, row);
  return [...byId.values()].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
}

export function selectedChatComment(state: ChatState | undefined, parentId: string | undefined) {
  if (!parentId) return undefined;
  return state?.pending.find((pending) => pending.id === parentId && pending.comment_id)?.comment_id
    ?? state?.notifications.find((notice) => notice.message_id === parentId && notice.comment_id)?.comment_id;
}

export function mergeChatTargetMessage(rows: ChatMessage[], targeted: ChatMessage[] = []) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  for (const row of targeted) byId.set(row.id, row);
  return [...byId.values()].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
}