import { resolveApproval } from "@/lib/engine";
import { body, fail, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const b = await body<{ decision: "approve" | "reject"; edits?: { to?: string; subject?: string; body?: string }; note?: string }>(req);
    if (b.decision !== "approve" && b.decision !== "reject") throw new Error("Invalid decision");
    return ok(await resolveApproval(id, b.decision, b.edits, b.note || ""));
  } catch (e) {
    return fail(e);
  }
}
