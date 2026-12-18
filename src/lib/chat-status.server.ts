/** During additive rollout only missing RPCs use the legacy status; outages never erase unread state. */
export async function readChatStatus(db: any) {
  const result = await db.rpc("staff_chat_status_v2");
  if (result.error?.code === "PGRST202" || result.error?.code === "42883") return db.rpc("staff_chat_status");
  return result;
}