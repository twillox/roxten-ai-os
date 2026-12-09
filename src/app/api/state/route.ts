import { snapshot } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const t0 = performance.now();
  const s = snapshot();
  const t1 = performance.now();
  const body = JSON.stringify(s);
  const t2 = performance.now();
  return new Response(body, { headers: { "Content-Type": "application/json", "Server-Timing": `snap;dur=${(t1 - t0).toFixed(1)}, json;dur=${(t2 - t1).toFixed(1)}` } });
}
