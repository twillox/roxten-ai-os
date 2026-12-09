import { createCompany, createSampleCompany, generateBlueprint, nextQuestion } from "@/lib/cofounder";
import { body, fail, ok } from "@/lib/api";
import type { Blueprint } from "@/lib/types";
import type { ChatMsg } from "@/lib/llm";

export const dynamic = "force-dynamic";

type Req =
  | { action: "question"; history: ChatMsg[] }
  | { action: "blueprint"; history: ChatMsg[] }
  | { action: "create"; blueprint: Blueprint; founderName: string; founderEmail: string; stage: string }
  | { action: "sample"; founderName: string; founderEmail: string };

export async function POST(req: Request) {
  try {
    const b = await body<Req>(req);
    if (b.action === "question") return ok(await nextQuestion(b.history || []));
    if (b.action === "blueprint") return ok(await generateBlueprint(b.history || []));
    if (b.action === "create") return ok(await createCompany(b));
    if (b.action === "sample") return ok(await createSampleCompany(b.founderName, b.founderEmail));
    throw new Error("Unknown action");
  } catch (e) {
    return fail(e);
  }
}
