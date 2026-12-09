import { handleCommand } from "@/lib/jarvis";
import { body, fail, ok } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const { text } = await body<{ text: string }>(req);
    return ok(await handleCommand(String(text || "")));
  } catch (e) {
    return fail(e);
  }
}
