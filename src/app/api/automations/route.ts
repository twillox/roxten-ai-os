import { createAutomation, deleteAutomation, runAutomation, updateAutomation } from "@/lib/automations";
import { body, fail, ok } from "@/lib/api";
import type { Automation } from "@/lib/types";

export const dynamic = "force-dynamic";

type Req =
  | { action: "create"; name?: string; command: string; every: Automation["every"]; time?: string; weekday?: number; assigneeId?: string | null }
  | { action: "update"; id: string; patch: Partial<Automation> }
  | { action: "run"; id: string }
  | { action: "delete"; id: string };

export async function POST(req: Request) {
  try {
    const b = await body<Req>(req);
    if (b.action === "create") return ok(createAutomation(b));
    if (b.action === "update") {
      const { enabled, name, command, every, time, weekday, assigneeId } = b.patch || {};
      const patch = Object.fromEntries(Object.entries({ enabled, name, command, every, time, weekday, assigneeId }).filter(([, v]) => v !== undefined));
      return ok(updateAutomation(b.id, patch));
    }
    if (b.action === "run") return ok({ missionId: runAutomation(b.id, true)?.id });
    if (b.action === "delete") {
      deleteAutomation(b.id);
      return ok({ ok: true });
    }
    throw new Error("Unknown action");
  } catch (e) {
    return fail(e);
  }
}
