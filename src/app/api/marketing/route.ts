import { body, fail, ok } from "@/lib/api";
import { audienceCount, createCampaign, deleteCampaign, sendCampaign } from "@/lib/marketing";
import type { Campaign } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  return ok(Object.fromEntries(["all", "lead", "customer", "subscribed"].map((a) => [a, audienceCount(a)])));
}

type Req =
  | { action: "create"; kind: Campaign["kind"]; brief: string; agentId?: string }
  | { action: "send"; id: string; audience: string; subject?: string; body?: string }
  | { action: "delete"; id: string };

export async function POST(req: Request) {
  try {
    const b = await body<Req>(req);
    if (b.action === "create") return ok({ id: createCampaign(b.kind, String(b.brief || ""), b.agentId).id });
    if (b.action === "send") return ok(await sendCampaign(b.id, b.audience, { subject: b.subject, body: b.body }));
    if (b.action === "delete") {
      deleteCampaign(b.id);
      return ok({ ok: true });
    }
    throw new Error("Unknown action");
  } catch (e) {
    return fail(e);
  }
}
