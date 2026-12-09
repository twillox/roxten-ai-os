import { db } from "@/lib/store";
import { fail, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

/** Full mission (all outputs + team chat). The live state only carries full text for recent ones. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const m = db().missions.find((x) => x.id === id);
    if (!m) throw new Error("Task not found");
    return ok(m);
  } catch (e) {
    return fail(e);
  }
}
