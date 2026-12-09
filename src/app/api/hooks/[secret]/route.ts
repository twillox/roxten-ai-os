import { NextResponse } from "next/server";
import { creds } from "@/lib/integrations";
import { handleCommand } from "@/lib/jarvis";

export const dynamic = "force-dynamic";

/** Incoming trigger for Zapier / Make / n8n / your backend: POST {"command": "..."} */
export async function POST(req: Request, { params }: { params: Promise<{ secret: string }> }) {
  const { secret } = await params;
  const c = creds("webhook");
  if (!c?.secret || c.secret !== secret) return NextResponse.json({ error: "Unknown hook" }, { status: 404 });
  try {
    const b = (await req.json()) as { command?: string; text?: string };
    const r = await handleCommand(String(b.command || b.text || ""));
    return NextResponse.json(r);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
