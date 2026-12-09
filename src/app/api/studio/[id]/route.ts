import { db } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const site = db().sites.find((s) => s.id === id);
  if (!site || !site.html) return new Response("Not found", { status: 404 });
  const v = Number(new URL(req.url).searchParams.get("v"));
  const html = Number.isInteger(v) && site.versions[v] ? site.versions[v].html : site.html;
  const download = new URL(req.url).searchParams.get("download");
  const file = site.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "website";
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      // The page is untrusted model output: keep it away from the app's origin.
      "Content-Security-Policy": "sandbox allow-scripts allow-forms allow-popups",
      ...(download ? { "Content-Disposition": `attachment; filename="${file}.html"` } : {}),
    },
  });
}
