import { NextResponse, type NextRequest } from "next/server";
import { completeOAuth } from "@/lib/oauth";

export const dynamic = "force-dynamic";

type Saved = { id: string; state: string; verifier: string; redirect: string; extra: Record<string, string> };

function saved(req: NextRequest, id: string): Saved {
  let s: Saved | null = null;
  try {
    s = JSON.parse(req.cookies.get("rox_oauth")?.value || "null");
  } catch {
    s = null;
  }
  if (!s || s.id !== id) throw new Error("The sign-in took too long or was opened in another browser. Press Connect again.");
  return s;
}

function done(req: NextRequest, q: string) {
  const res = NextResponse.redirect(new URL(`/integrations?${q}`, req.nextUrl.origin));
  res.cookies.delete("rox_oauth");
  return res;
}

/** Step 2: the provider sends the user back here with a code; exchange it and save the connection. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sp = req.nextUrl.searchParams;
  try {
    if (sp.get("error")) throw new Error(sp.get("error") === "access_denied" ? "You cancelled the sign-in" : String(sp.get("error_description") || sp.get("error")));
    const s = saved(req, id);
    if (!sp.get("state") || sp.get("state") !== s.state) throw new Error("Security check failed. Press Connect again.");
    const code = sp.get("code");
    if (!code) throw new Error("No sign-in code came back. Press Connect again.");
    const status = await completeOAuth(id, { code, redirect: s.redirect, verifier: s.verifier, extra: s.extra });
    return done(req, `connected=${id}&status=${encodeURIComponent(status)}`);
  } catch (e) {
    return done(req, `error=${encodeURIComponent((e as Error).message)}&open=${id}`);
  }
}

/** Trello returns its token in the URL fragment; the /connect/trello page posts it here. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    if (id !== "trello") throw new Error("Not supported");
    const s = saved(req, id);
    const { token } = (await req.json()) as { token?: string };
    if (!token || !/^[A-Za-z0-9]{32,}$/.test(token)) throw new Error("Trello didn't return a valid token");
    const status = await completeOAuth(id, { code: token, redirect: s.redirect, verifier: s.verifier, extra: s.extra });
    const res = NextResponse.json({ ok: true, status });
    res.cookies.delete("rox_oauth");
    return res;
  } catch (e) {
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 400 });
  }
}
