import { buildSite, deleteSite, restoreVersion, reviseSite } from "@/lib/studio";
import { body, fail, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

type Req =
  | { action: "build"; prompt: string; name?: string; builderId?: string }
  | { action: "revise"; id: string; request: string }
  | { action: "restore"; id: string; index: number }
  | { action: "delete"; id: string };

export async function POST(req: Request) {
  try {
    const b = await body<Req>(req);
    if (b.action === "build") return ok({ id: buildSite(String(b.prompt || ""), b.name, b.builderId).id });
    if (b.action === "revise") return ok({ id: reviseSite(b.id, String(b.request || "")).id });
    if (b.action === "restore") return ok({ id: restoreVersion(b.id, Number(b.index)).id });
    if (b.action === "delete") {
      deleteSite(b.id);
      return ok({ ok: true });
    }
    throw new Error("Unknown action");
  } catch (e) {
    return fail(e);
  }
}
