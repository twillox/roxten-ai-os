import { chatWithEmployee, deleteMemory, fireEmployee, giveFeedback, updateEmployee } from "@/lib/employees";
import { startMission } from "@/lib/engine";
import { body, fail, ok } from "@/lib/api";
import type { ChatMsg } from "@/lib/llm";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    return ok(updateEmployee(id, await body(req)));
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    fireEmployee(id);
    return ok({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

type Action =
  | { action: "chat"; history: ChatMsg[]; message: string }
  | { action: "assign"; task: string }
  | { action: "feedback"; positive: boolean; text: string }
  | { action: "forget"; memoryId: string };

export async function POST(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const b = await body<Action>(req);
    if (b.action === "chat") return ok(await chatWithEmployee(id, b.history || [], String(b.message || "")));
    if (b.action === "assign") {
      if (!b.task?.trim()) throw new Error("Describe the task.");
      return ok({ missionId: startMission(b.task, { assigneeId: id }).id });
    }
    if (b.action === "feedback") {
      giveFeedback(id, !!b.positive, String(b.text || ""));
      return ok({ ok: true });
    }
    if (b.action === "forget") {
      deleteMemory(id, b.memoryId);
      return ok({ ok: true });
    }
    throw new Error("Unknown action");
  } catch (e) {
    return fail(e);
  }
}
