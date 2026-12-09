import { body, fail, ok } from "@/lib/api";
import { analyzeInbox, autoProcess, draftReply, inboxReport, sendReply, syncInbox } from "@/lib/inbox";
import { db, touch } from "@/lib/store";
import type { InboxMeta } from "@/lib/types";

export const dynamic = "force-dynamic";

type Req =
  | { action: "sync" }
  | { action: "draft"; id: string }
  | { action: "send"; id: string; body?: string }
  | { action: "archive"; id: string }
  | { action: "get"; id: string }
  | { action: "report" }
  | { action: "settings"; meta: Partial<InboxMeta> };

export async function POST(req: Request) {
  try {
    const b = await body<Req>(req);
    const d = db();
    switch (b.action) {
      case "sync": {
        const added = await syncInbox(40);
        const analyzed = await analyzeInbox();
        const processed = await autoProcess();
        return ok({ added, analyzed, processed });
      }
      case "get": {
        const e = d.inbox.find((x) => x.id === b.id);
        if (!e) throw new Error("Email not found");
        return ok(e);
      }
      case "draft":
        return ok(await draftReply(b.id));
      case "send":
        return ok(await sendReply(b.id, b.body));
      case "archive": {
        const e = d.inbox.find((x) => x.id === b.id);
        if (e) e.status = "archived";
        touch("inbox");
        return ok({ ok: true });
      }
      case "report":
        return ok(await inboxReport());
      case "settings": {
        const m = b.meta || {};
        if (m.autoReply && ["off", "draft", "smart"].includes(m.autoReply)) {
          if (m.autoReply !== "off" && d.inboxMeta.autoReply === "off") d.inboxMeta.enabledAt = Date.now();
          d.inboxMeta.autoReply = m.autoReply;
        }
        if (Array.isArray(m.categories)) d.inboxMeta.categories = m.categories.map(String);
        if (m.agentId !== undefined) d.inboxMeta.agentId = m.agentId || null;
        touch("inbox");
        return ok(d.inboxMeta);
      }
    }
    throw new Error("Unknown action");
  } catch (e) {
    return fail(e);
  }
}
