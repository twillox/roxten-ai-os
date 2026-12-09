import { body, fail, ok } from "@/lib/api";
import { getConfig, mask, saveConfig } from "@/lib/config";
import { PROVIDERS, testProvider } from "@/lib/llm";
import { verifySmtp } from "@/lib/email";
import { logEvent, touch } from "@/lib/store";

export const dynamic = "force-dynamic";

function view() {
  const c = getConfig();
  return {
    ai: c.ai ? { provider: c.ai.provider, model: c.ai.model || "", keyMasked: mask(c.ai.apiKey) } : null,
    smtp: c.smtp ? { host: c.smtp.host, port: c.smtp.port, user: c.smtp.user, from: c.smtp.from || "", passSet: !!c.smtp.pass } : null,
    providers: PROVIDERS.map((p) => ({ id: p.id, label: p.label, needsKey: p.needsKey, keyUrl: p.keyUrl || "", models: p.models, defaultModel: p.defaultModel })),
  };
}

export async function GET() {
  return ok(view());
}

type Body =
  | { action: "ai-save"; provider: string; apiKey?: string; model?: string }
  | { action: "ai-reset" }
  | { action: "smtp-save"; host: string; port: number; user: string; pass?: string; from?: string }
  | { action: "smtp-remove" };

export async function POST(req: Request) {
  try {
    const b = await body<Body>(req);
    const c = getConfig();
    if (b.action === "ai-save") {
      const key = (b.apiKey || "").trim() || (c.ai?.provider === b.provider ? c.ai.apiKey || "" : "");
      const t = await testProvider(b.provider, key, b.model);
      if (!t.ok) throw new Error(t.detail);
      saveConfig({ ai: { provider: b.provider, apiKey: key || undefined, model: t.model } });
      logEvent({ type: "config", actorId: "founder", text: `Connected AI provider ${PROVIDERS.find((p) => p.id === b.provider)?.label} (${t.model})` });
      touch("config");
      return ok({ ...view(), detail: t.detail });
    }
    if (b.action === "ai-reset") {
      saveConfig({ ai: undefined });
      logEvent({ type: "config", actorId: "founder", text: "Switched back to the built-in free AI model" });
      touch("config");
      return ok(view());
    }
    if (b.action === "smtp-save") {
      const pass = (b.pass || "").trim() || c.smtp?.pass || "";
      const s = { host: (b.host || "smtp.gmail.com").trim(), port: Number(b.port) || 465, user: b.user.trim(), pass, from: (b.from || "").trim() || undefined };
      if (!s.user || !s.pass) throw new Error("Enter your email address and app password");
      const v = await verifySmtp(s);
      if (!v.ok) throw new Error(v.detail);
      saveConfig({ smtp: s });
      logEvent({ type: "config", actorId: "founder", text: `Connected email account ${s.user}` });
      touch("config");
      return ok({ ...view(), detail: v.detail });
    }
    if (b.action === "smtp-remove") {
      saveConfig({ smtp: undefined });
      touch("config");
      return ok(view());
    }
    throw new Error("Unknown action");
  } catch (e) {
    return fail(e);
  }
}
