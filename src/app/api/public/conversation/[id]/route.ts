import { getConversation } from "@/lib/frontdesk";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Lets a customer's chat window pick up replies from a human team member. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = getConversation(id);
  if (!c) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const after = Number(new URL(req.url).searchParams.get("after") || 0);
  return NextResponse.json(
    { status: c.status, messages: c.messages.filter((m) => m.at > after && (m.from === "human" || m.from === "agent")).map((m) => ({ id: m.id, at: m.at, from: m.from, text: m.text })) },
    { headers: { "Access-Control-Allow-Origin": "*" } },
  );
}
