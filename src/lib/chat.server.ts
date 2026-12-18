import { CHAT_BUCKET, validateChatFile } from "./chat-rules";
import type { ChatMessage, ChatState } from "./chat-rules";
import { readChatStatus } from "./chat-status.server";

export async function chatRole(db: any, userId: string) {
  const { data, error } = await db.from("user_roles").select("role").eq("user_id", userId);
  if (error) throw new Error("تعذر التحقق من العضوية");
  const roles = (data ?? []).map((r: { role: string }) => r.role);
  if (roles.includes("admin")) return "admin";
  if (roles.includes("employee")) return "employee";
  return null;
}

export async function chatRpc(db: any, name: string, args: Record<string, unknown> = {}) {
  const { data, error } = await db.rpc(name, args);
  if (error) throw new Error(error.message ?? "تعذر تنفيذ الطلب");
  return data;
}

async function attachmentUrls(db: any, messages: ChatMessage[]) {
  const attachments = messages.flatMap((message) => message.attachments ?? []);
  if (!attachments.length) return messages;
  // Caller-scoped metadata policy + read RPC checked membership before this privileged storage operation.
  const { data: rows, error } = await db.from("staff_chat_attachments").select("id,path,mime,name").in("id", attachments.map((a) => a.id));
  if (error || !rows) throw new Error("تعذر تحميل المرفق");
  const byId = new Map<string, { path: string; mime: string; name: string }>(rows.map((r: any) => [r.id, r]));
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await Promise.all(attachments.map(async (attachment) => {
    const data = byId.get(attachment.id);
    if (!data) throw new Error("تعذر تحميل المرفق");
    const { data: signed, error: signError } = await supabaseAdmin.storage.from(CHAT_BUCKET)
      .createSignedUrl(data.path, 60, /^(image|audio|video)\//.test(data.mime) ? undefined : { download: data.name });
    if (signError || !signed?.signedUrl) throw new Error("تعذر فتح المرفق");
    attachment.url = signed.signedUrl;
  }));
  return messages;
}

export async function chatState(db: any, userId: string): Promise<ChatState> {
  const role = await chatRole(db, userId);
  const inactive: ChatState = { enabled: false, userId, role: role ?? "customer", owner: false, open: false, members: [], pending: [], notifications: [] };
  if (!role) return inactive;
  const { data, error } = await readChatStatus(db);
  // Additive, review-only rollout: old schema means no group. Any other error fails closed, not an empty unread list.
  if (error?.code === "PGRST202" || error?.code === "42883") return inactive;
  if (error || !data) throw new Error("تعذر التحقق من الرسائل الإجبارية؛ حاول مرة أخرى");
  const state = data as ChatState;
  if (state.enabled && state.incoming === undefined) {
    // Older installed status RPC has no arrival cursor; derive it from RLS-readable messages so sounds still work.
    const { data: latest } = await db.from("staff_chat_messages").select("id,created_at")
      .neq("sender_id", userId).is("deleted_at", null).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1);
    state.incoming = latest?.[0] ? { id: latest[0].id, created_at: latest[0].created_at } : null;
  }
  const hydrated: ChatMessage[] = [];
  for (const pending of state.pending) {
    if (pending.comment_id) { hydrated.push(pending); continue; }
    const rows = await chatRpc(db, "staff_chat_read", { p_id: pending.id });
    if (!rows[0]) throw new Error("تعذر فتح الرسالة الإجبارية");
    hydrated.push(rows[0]);
  }
  state.pending = await attachmentUrls(db, hydrated);
  return state;
}

export async function chatRead(db: any, userId: string, before?: string, id?: string, beforeId?: string) {
  if (!await chatRole(db, userId)) throw new Error("غير مصرح");
  const messages = await chatRpc(db, "staff_chat_read", { p_before: before ?? null, p_id: id ?? null, p_before_id: beforeId ?? null });
  const visible = messages as ChatMessage[];
  await markEmployeeComments(visible);
  return attachmentUrls(db, visible);
}

/** Only enrich IDs already returned by the caller-scoped message RPC. */
export async function markEmployeeComments(messages: ChatMessage[], adminDb?: any) {
  const remaining = new Set(messages.filter((message) => !message.deleted_at).map((message) => message.id));
  if (!remaining.size) return;
  const db = adminDb ?? (await import("@/integrations/supabase/client.server")).supabaseAdmin;
  const { data: roles, error: roleError } = await db.from("user_roles").select("user_id,role").in("role", ["employee", "admin"]);
  if (roleError) throw new Error("تعذر التحقق من تعليقات الموظفين");
  const admins = new Set((roles ?? []).filter((row: { role: string }) => row.role === "admin").map((row: { user_id: string }) => row.user_id));
  const employees = [...new Set<string>((roles ?? []).filter((row: { user_id: string; role: string }) => row.role === "employee" && !admins.has(row.user_id)).map((row: { user_id: string }) => row.user_id))];
  const marked = new Set<string>();
  let cursor: string | undefined;
  while (employees.length && remaining.size) {
    let query = db.from("staff_chat_comments").select("id,message_id").in("message_id", [...remaining]).in("sender_id", employees).order("id").limit(1000);
    if (cursor) query = query.gt("id", cursor);
    const { data: rows, error } = await query;
    if (error) throw new Error("تعذر التحقق من تعليقات الموظفين");
    for (const row of rows ?? []) { marked.add(row.message_id); remaining.delete(row.message_id); }
    if (!rows?.length || rows.length < 1000) break;
    cursor = rows.at(-1)?.id;
    if (!cursor) break;
  }
  for (const message of messages) message.has_employee_comment = marked.has(message.id);
}

export async function chatUpload(db: any, userId: string, file: File, target: "message" | "comment" = "message") {
  if (!await chatRole(db, userId)) throw new Error("غير مصرح");
  if (file.size > 25 * 1024 * 1024) throw new Error("الحد الأقصى للمرفق 25 ميجابايت");
  const declaredMime = file.type.split(";")[0] ?? "";
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { mime } = validateChatFile(file.name, declaredMime, bytes);
  // Comments stay open while the group is closed, so they reserve through their own caller-scoped RPC.
  const reservation = target === "comment"
    ? await chatRpc(db, "staff_chat_comment_reserve", { p_name: file.name, p_mime: mime, p_size: bytes.length })
    : await chatRpc(db, "staff_chat_mutate", { p_action: "reserve", p_data: { name: file.name, mime, size: bytes.length } });
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.storage.from(CHAT_BUCKET).upload(reservation.path, bytes, { contentType: mime, upsert: false });
  if (error) throw new Error("فشل رفع الملف؛ لم يتم إرسال المرفق");
  await chatRpc(supabaseAdmin, "staff_chat_upload_ready", { p_id: reservation.id, p_user: userId });
  return { id: reservation.id as string, name: file.name, mime, size: bytes.length };
}

type CommentRow = { id: string; attachments?: { id: string; url?: string }[] };
/** Signs comment files. Rows come from the caller-scoped read RPC, which already checked the parent message. */
export async function commentAttachmentUrls<T extends CommentRow>(comments: T[]) {
  const owners = new Map<string, string>();
  for (const comment of comments) for (const attachment of comment.attachments ?? []) owners.set(attachment.id, comment.id);
  if (!owners.size) return comments;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: rows, error } = await supabaseAdmin.from("staff_chat_attachments" as never).select("id,path,mime,name,comment_id").in("id", [...owners.keys()]);
  if (error || !rows) throw new Error("تعذر تحميل المرفق");
  const byId = new Map((rows as unknown as { id: string; path: string; mime: string; name: string; comment_id: string | null }[]).map((row) => [row.id, row]));
  await Promise.all(comments.flatMap((comment) => (comment.attachments ?? []).map(async (attachment) => {
    const data = byId.get(attachment.id);
    // Never sign a file that is not attached to the comment the caller was allowed to read.
    if (!data || data.comment_id !== comment.id) throw new Error("تعذر تحميل المرفق");
    const { data: signed, error: signError } = await supabaseAdmin.storage.from(CHAT_BUCKET)
      .createSignedUrl(data.path, 60, /^(image|audio|video)\//.test(data.mime) ? undefined : { download: data.name });
    if (signError || !signed?.signedUrl) throw new Error("تعذر فتح المرفق");
    attachment.url = signed.signedUrl;
  })));
  return comments;
}
