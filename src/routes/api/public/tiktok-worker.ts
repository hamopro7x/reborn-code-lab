import { createFileRoute } from "@tanstack/react-router";
import { handleTikTokWorker } from "@/lib/tiktok/worker.server";
export const Route = createFileRoute("/api/public/tiktok-worker")({ server: { handlers: { POST: ({ request }) => handleTikTokWorker(request) } } });
