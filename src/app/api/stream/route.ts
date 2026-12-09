import { bus } from "@/lib/store";
import { ensureScheduler } from "@/lib/automations";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  ensureScheduler();
  const encoder = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      const send = (data: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(data));
        } catch {
          closed = true;
        }
      };
      send(`retry: 2000\ndata: {"type":"hello"}\n\n`);
      let pending: NodeJS.Timeout | null = null;
      const onChange = (reason: string) => {
        if (pending) return; // coalesce bursts
        pending = setTimeout(() => {
          pending = null;
          send(`data: ${JSON.stringify({ type: "change", reason })}\n\n`);
        }, 400); // one refresh per burst, not one per tiny change
      };
      const ping = setInterval(() => send(`: ping\n\n`), 20000);
      bus().on("change", onChange);
      cleanup = () => {
        closed = true;
        clearInterval(ping);
        if (pending) clearTimeout(pending);
        bus().off("change", onChange);
      };
      req.signal.addEventListener("abort", () => {
        cleanup();
        try { controller.close(); } catch {}
      });
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" },
  });
}
