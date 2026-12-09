import { deployPreset, generateCandidates, hireCandidate, interviewCandidate } from "@/lib/employees";
import { body, fail, ok } from "@/lib/api";
import type { Candidate } from "@/lib/types";
import type { ChatMsg } from "@/lib/llm";
import { db } from "@/lib/store";

export const dynamic = "force-dynamic";

type Req =
  | { action: "candidates"; role: string; description: string }
  | { action: "interview"; candidate: Candidate; history: ChatMsg[]; message: string }
  | { action: "hire"; candidate: Candidate }
  | { action: "preset"; role: string };

export async function POST(req: Request) {
  try {
    if (!db().company) throw new Error("Create your company first.");
    const b = await body<Req>(req);
    if (b.action === "candidates") {
      if (!b.role?.trim()) throw new Error("Enter a role to hire for.");
      return ok({ candidates: await generateCandidates(b.role.trim(), b.description || "") });
    }
    if (b.action === "interview") return ok({ reply: await interviewCandidate(b.candidate, b.history || [], b.message) });
    if (b.action === "hire") return ok(hireCandidate(b.candidate));
    if (b.action === "preset") return ok(deployPreset(b.role));
    throw new Error("Unknown action");
  } catch (e) {
    return fail(e);
  }
}
