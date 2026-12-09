import { addDocument, deleteDocument, search } from "@/lib/knowledge";
import { body, fail, ok } from "@/lib/api";
import { db } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = url.searchParams.get("q") || "";
  const docId = url.searchParams.get("doc");
  if (docId) {
    const doc = db().docs.find((d) => d.id === docId);
    if (!doc) return fail("Document not found", 404);
    return ok({ title: doc.title, text: doc.chunks.map((c) => c.text).join("\n\n") });
  }
  return ok({ hits: search(q, 6) });
}

export async function POST(req: Request) {
  try {
    const b = await body<{ title: string; text: string; tags?: string[] }>(req);
    if (!b.text?.trim()) throw new Error("Document is empty.");
    if (b.text.length > 2_000_000) throw new Error("Document is too large (max 2 MB of text).");
    const doc = addDocument(b.title || "Untitled", b.text, "upload", (b.tags || []).slice(0, 8));
    return ok({ id: doc.id, chunks: doc.chunks.length });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return fail("Missing id");
  deleteDocument(id);
  return ok({ ok: true });
}
