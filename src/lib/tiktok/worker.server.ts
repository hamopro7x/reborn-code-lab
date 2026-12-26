import { safeEqual } from "./crypto.server";
import { workerSchema } from "./browser-rules";
import { browserEnabled } from "./browser.server";
const headers = { "Cache-Control": "no-store", "Content-Type": "application/json" };
export async function handleTikTokWorker(request: Request) {
  const token = process.env["TIKTOK_WORKER_TOKEN"] ?? "";
  if (!browserEnabled() || !safeEqual(request.headers.get("authorization") ?? "", "Bearer " + token)) return new Response("{}", { status: 401, headers });
  try {
    // Bound the bytes read, not only Content-Length (which callers can omit).
    const reader = request.body?.getReader();
    if (!reader) return new Response("{}", { status: 400, headers });
    const parts: Uint8Array[] = []; let size = 0;
    while (true) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > 190000) { await reader.cancel(); return new Response("{}", { status: 413, headers }); } parts.push(value); }
    const all = new Uint8Array(size); let offset = 0; for (const p of parts) { all.set(p, offset); offset += p.length; }
    const parsed = workerSchema.safeParse(JSON.parse(new TextDecoder().decode(all)));
    if (!parsed.success) return new Response("{}", { status: 400, headers });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db: any = supabaseAdmin; const d = parsed.data;
    const result = d.action === "claim" ? await db.rpc("tiktok_browser_claim") : await db.rpc("tiktok_browser_report", { p_id: d.id, p_generation: d.generation, p_claim: d.claim_token, p_event: d.event, p_data: d.data });
    if (result.error) return new Response("{}", { status: 409, headers });
    return Response.json({ job: result.data }, { headers });
  } catch { return new Response("{}", { status: 400, headers }); }
}
