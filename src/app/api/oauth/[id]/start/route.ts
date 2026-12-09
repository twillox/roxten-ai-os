import { NextResponse, type NextRequest } from "next/server";
import { clientOf, oauthFor, pkce, redirectUri } from "@/lib/oauth";

export const dynamic = "force-dynamic";

/** Step 1 of one-click connect: send the user to the provider's sign-in & "Allow" screen. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const back = (q: string) => NextResponse.redirect(new URL(`/integrations?${q}`, req.nextUrl.origin));
  const p = oauthFor(id);
  if (!p) return back(`error=${encodeURIComponent("This app has no one-click connect")}`);
  const cl = clientOf(p);
  if (!cl.ready) return back(`error=${encodeURIComponent(`${p.label} one-click connect isn't set up yet. The app owner adds ${[p.env.id, p.env.secret].filter(Boolean).join(" and ")} to .env.local.`)}&setup=${id}`);

  const { verifier, challenge, state } = pkce();
  const redirect = redirectUri(req.nextUrl.origin, id);
  const extra: Record<string, string> = {};
  for (const k of ["url", "asContacts"]) {
    const v = req.nextUrl.searchParams.get(k);
    if (v) extra[k] = v.slice(0, 500);
  }
  if (id === "sheets" && !extra.url) return back(`error=${encodeURIComponent("Paste your Google Sheet link first, then press Connect with Google")}&open=sheets`);

  const url = id === "trello"
    ? `https://trello.com/1/authorize?${new URLSearchParams({ expiration: "never", name: "Roxten", scope: "read,write", response_type: "token", key: cl.id, callback_method: "fragment", return_url: redirect })}`
    : p.authorize!({ clientId: cl.id, redirect, state, challenge });

  const res = NextResponse.redirect(url);
  res.cookies.set("rox_oauth", JSON.stringify({ id, state, verifier, redirect, extra }), {
    httpOnly: true,
    sameSite: "lax",
    secure: req.nextUrl.protocol === "https:",
    path: "/",
    maxAge: 600,
  });
  return res;
}
