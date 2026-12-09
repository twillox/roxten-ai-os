import { executeActionItems, founderMessage, pauseMeeting, startMeeting, wrapUp } from "@/lib/boardroom";
import { body, fail, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

type Req =
  | { action: "start"; topic: string; participantIds: string[] }
  | { action: "message"; meetingId: string; text: string; replyTo?: string | null }
  | { action: "pause"; meetingId: string }
  | { action: "wrap"; meetingId: string }
  | { action: "execute"; meetingId: string; index?: number };

export async function POST(req: Request) {
  try {
    const b = await body<Req>(req);
    if (b.action === "start") return ok({ id: startMeeting(String(b.topic || ""), Array.isArray(b.participantIds) ? b.participantIds : []).id });
    if (b.action === "message") return ok({ id: founderMessage(b.meetingId, String(b.text || ""), b.replyTo || null).id });
    if (b.action === "pause") return ok(pauseMeeting(b.meetingId));
    if (b.action === "wrap") {
      void wrapUp(b.meetingId);
      return ok({ started: true });
    }
    if (b.action === "execute") return ok({ missionIds: executeActionItems(b.meetingId, typeof b.index === "number" ? b.index : undefined) });
    throw new Error("Unknown action");
  } catch (e) {
    return fail(e);
  }
}
