import { customerMessage, publicAgent } from "@/lib/frontdesk";
import { db } from "@/lib/store";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
const hits = new Map<string, number[]>();

function limited(ip: string) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  arr.push(now);
  hits.set(ip, arr);
  return arr.length > 20;
}

export function OPTIONS() {
  return new NextResponse(null, { headers: CORS });
}

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const a = publicAgent(slug);
  if (!a || !a.external) return NextResponse.json({ error: "Not found" }, { status: 404, headers: CORS });
  const co = db().company;
  return NextResponse.json({ name: a.name, role: a.role, color: a.color, greeting: a.external.greeting, voice: a.external.voice, enabled: a.external.enabled, company: co?.name || "", tagline: a.tagline, abilities: a.external.abilities }, { headers: CORS });
}

export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    if (limited(ip)) return NextResponse.json({ error: "Too many messages — please wait a moment." }, { status: 429, headers: CORS });
    const b = (await req.json()) as { conversationId?: string; text?: string; channel?: string; customer?: Record<string, string> };
    const channel = b.channel === "voice" ? "voice" : b.channel === "embed" ? "embed" : "web";
    const r = await customerMessage({ slug, conversationId: b.conversationId || null, text: String(b.text || ""), channel, customer: b.customer });
    return NextResponse.json(r, { headers: CORS });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400, headers: CORS });
  }
}
