import { NextResponse } from "next/server";
import { createHash } from "crypto";

export async function POST(req: Request) {
  const pw = process.env.ADMIN_PASSWORD;
  const { password } = (await req.json().catch(() => ({}))) as { password?: string };
  if (!pw) return NextResponse.json({ ok: true });
  if (password !== pw) {
    await new Promise((r) => setTimeout(r, 800));
    return NextResponse.json({ error: "Wrong password" }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set("rox_auth", createHash("sha256").update(`roxten:${pw}`).digest("hex"), { httpOnly: true, sameSite: "lax", secure: req.url.startsWith("https"), path: "/", maxAge: 60 * 60 * 24 * 30 });
  return res;
}
