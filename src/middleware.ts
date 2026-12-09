import { NextResponse, type NextRequest } from "next/server";

/**
 * Optional founder login. Set ADMIN_PASSWORD in .env.local (required when the app is online).
 * Customer-facing routes (agent links, widget, public APIs, webhooks, calendar feed) stay public.
 */
const PUBLIC = [/^\/a\//, /^\/api\/public\//, /^\/embed\.js/, /^\/api\/hooks\//, /^\/api\/calendar/, /^\/login/, /^\/api\/login/, /^\/_next\//, /^\/favicon/];

async function digest(s: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`roxten:${s}`));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function middleware(req: NextRequest) {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) return NextResponse.next();
  const path = req.nextUrl.pathname;
  if (PUBLIC.some((r) => r.test(path))) return NextResponse.next();
  if (req.cookies.get("rox_auth")?.value === (await digest(pw))) return NextResponse.next();
  if (path.startsWith("/api/")) return NextResponse.json({ error: "Login required" }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = `?next=${encodeURIComponent(path)}`;
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };
