import { describe, expect, it, vi } from "vitest";
import { markEmployeeComments } from "./chat.server";
import type { ChatMessage } from "./chat-rules";

const message = (id: string, deleted_at: string | null = null): ChatMessage => ({
  id, deleted_at, sender_id: "admin", sender_name: "أدمن", body: "رسالة", created_at: "2026-12-17T21:00:00Z",
  edited_at: null, mandatory: false, attachments: [], mentions: [], poll: null, votes: [],
});
function database(comments: { id: string; message_id: string; sender_id: string }[]) {
  const filters: Record<string, string[]> = {};
  let cursor = "";
  const query: any = {
    select: () => query, order: () => query, limit: () => query,
    in: (key: string, values: string[]) => { filters[key] = values; return query; },
    gt: (_key: string, value: string) => { cursor = value; return query; },
    then: (resolve: (value: unknown) => unknown) => resolve({ data: comments.filter((row) =>
      filters["message_id"]?.includes(row.message_id) && filters["sender_id"]?.includes(row.sender_id) && row.id > cursor).slice(0, 1000), error: null }),
  };
  return { from: vi.fn((table: string) => table === "user_roles" ? {
    select: () => ({ in: async () => ({ data: [{ user_id: "employee", role: "employee" }, { user_id: "admin", role: "admin" }, { user_id: "admin", role: "employee" }], error: null }) }),
  } : query) };
}
describe("employee comment date marker", () => {
  it("marks only messages with an employee comment, never admin-only or hidden/deleted messages", async () => {
    const rows = [message("yes"), message("admin-only"), message("empty"), message("deleted", "2026-12-17")];
    await markEmployeeComments(rows, database([
      { id: "1", message_id: "yes", sender_id: "employee" },
      { id: "2", message_id: "admin-only", sender_id: "admin" },
      { id: "3", message_id: "hidden", sender_id: "employee" },
      { id: "4", message_id: "deleted", sender_id: "employee" },
    ]));
    expect(rows.map((row) => row.has_employee_comment)).toEqual([true, false, false, false]);
  });
  it("finds employee comments beyond the first page without retaining all comment history", async () => {
    const rows = [message("many"), message("later")];
    const comments = Array.from({ length: 1000 }, (_, i) => ({ id: String(i).padStart(5, "0"), message_id: "many", sender_id: "employee" }));
    comments.push({ id: "99999", message_id: "later", sender_id: "employee" });
    await markEmployeeComments(rows, database(comments));
    expect(rows.map((row) => row.has_employee_comment)).toEqual([true, true]);
  });
});