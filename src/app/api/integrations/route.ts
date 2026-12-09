import { body, fail, ok } from "@/lib/api";
import { connectIntegration, creds, detectTelegramChat, disconnectIntegration, integrationView } from "@/lib/integrations";

export const dynamic = "force-dynamic";

export async function GET() {
  return ok(integrationView());
}

export async function POST(req: Request) {
  try {
    const b = await body<{ action: "connect" | "disconnect" | "detect-telegram"; id: string; values?: Record<string, string> }>(req);
    if (b.action === "connect") return ok({ status: await connectIntegration(b.id, b.values || {}), list: integrationView() });
    if (b.action === "disconnect") {
      disconnectIntegration(b.id);
      return ok({ list: integrationView() });
    }
    if (b.action === "detect-telegram") {
      const token = (b.values?.token && !b.values.token.includes("••••") ? b.values.token : creds("telegram")?.token) || "";
      if (!token) throw new Error("Enter the bot token first");
      return ok(await detectTelegramChat(token));
    }
    throw new Error("Unknown action");
  } catch (e) {
    return fail(e);
  }
}
