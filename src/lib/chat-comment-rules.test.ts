import { describe, expect, it, vi } from "vitest";
import { commentSendSchema, mergeChatComments, mergeChatTargetMessage, selectedChatComment, type ChatComment } from "./chat-comment-rules";
import { readChatStatus } from "./chat-status.server";
import { canAcknowledgeChatMessage, type ChatMessage, type ChatState } from "./chat-rules";

const id = "00000000-0000-4000-8000-000000000001";
describe("comment targeting rules", () => {
  it("requires explicit mandatory recipients independently of ordinary mentions", () => {
    expect(commentSendSchema.safeParse({ messageId: id, body: "comment", mandatory: true, everyone: true }).success).toBe(false);
    expect(commentSendSchema.safeParse({ messageId: id, body: "comment", mandatoryMentions: [id] }).success).toBe(false);
    expect(commentSendSchema.parse({ messageId: id, body: "comment", mandatory: true, mandatoryMentions: [id] }).mentions).toEqual([]);
  });
  it("keeps targeting on attachment-only comments", () => {
    expect(commentSendSchema.parse({ messageId: id, body: "", attachments: [id], mandatory: true, mandatoryMentions: [id] }).mandatory).toBe(true);
  });
  it("merges a target beyond the first page without duplicates or stale acknowledgment flags", () => {
    const row: ChatComment = { id, message_id: id, sender_id: id, sender_name: "owner", body: "comment", created_at: "2026-12-18T12:00:00Z", requires_ack: true };
    const target = { ...row, requires_ack: false };
    expect(mergeChatComments([row], [target])).toEqual([target]);
    expect(mergeChatComments([row], [{ ...target, id: "later", created_at: "2026-12-18T13:00:00Z" }]).map((item) => item.id)).toEqual([id, "later"]);
  });
  it("never acknowledges the parent message in place of its mandatory comment", () => {
    const message = { id, deleted_at: null } as ChatMessage;
    const state = { role: "employee", pending: [{ ...message, comment_id: "comment" }] } as ChatState;
    expect(canAcknowledgeChatMessage(message, state)).toBe(false);
  });
  it("selects only the requested parent even when several threads have notifications", () => {
    const state = { pending: [], notifications: [{ message_id: "a", comment_id: "first" }, { message_id: "b", comment_id: "second" }] } as unknown as ChatState;
    expect(selectedChatComment(state, undefined)).toBeUndefined();
    expect(selectedChatComment(state, "b")).toBe("second");
    expect(selectedChatComment(state, "missing")).toBeUndefined();
  });
  it("adds a target parent outside the current page without duplicating a parent already loaded", () => {
    const old = { id: "old", created_at: "2026-12-17T12:00:00Z" } as ChatMessage;
    const recent = { id: "recent", created_at: "2026-12-18T12:00:00Z" } as ChatMessage;
    expect(mergeChatTargetMessage([recent], [old]).map((row) => row.id)).toEqual(["old", "recent"]);
    expect(mergeChatTargetMessage([old, recent], [old])).toHaveLength(2);
  });
  it("does not fall back to legacy unread status on operational failure", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { code: "57014" } });
    expect((await readChatStatus({ rpc })).error.code).toBe("57014");
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it("uses legacy status only when the additive RPC has not been installed", async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: null, error: { code: "PGRST202" } }).mockResolvedValueOnce({ data: { pending: [id] }, error: null });
    expect((await readChatStatus({ rpc })).data.pending).toEqual([id]);
    expect(rpc).toHaveBeenLastCalledWith("staff_chat_status");
  });
});