"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Check, ExternalLink, KeyRound, Mail, Sparkles, Zap } from "lucide-react";
import { useApp } from "@/components/StateProvider";
import { PageHeader, Spinner } from "@/components/ui";
import { AppIcon } from "@/components/AppIcon";

interface ProviderOpt { id: string; label: string; needsKey: boolean; keyUrl: string; models: string[]; defaultModel: string }
interface SettingsView {
  ai: { provider: string; model: string; keyMasked: string } | null;
  smtp: { host: string; port: number; user: string; from: string; passSet: boolean } | null;
  providers: ProviderOpt[];
  detail?: string;
}

const BLURB: Record<string, string> = {
  free: "Built in. No key needed.",
  cerebras: "Free key. Very fast.",
  mistral: "Free tier.",
  groq: "Free key. Fastest. Recommended.",
  gemini: "Free key. Great quality.",
  openai: "Paid.",
  openrouter: "Many models, one key.",
  nvidia: "Free key.",
  ollama: "Runs on this PC.",
};

export default function SettingsPage() {
  const { state, api, toast } = useApp();
  const router = useRouter();
  const [cfg, setCfg] = useState<SettingsView | null>(null);
  const [provider, setProvider] = useState("groq");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("openai/gpt-oss-120b");
  const [smtp, setSmtp] = useState({ host: "smtp.gmail.com", port: 465, user: "", pass: "", from: "" });
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/settings").then((r) => r.json()).then((v: SettingsView) => {
      setCfg(v);
      if (v.ai) { setProvider(v.ai.provider); setModel(v.ai.model); }
      if (v.smtp) setSmtp((s) => ({ ...s, host: v.smtp!.host, port: v.smtp!.port, user: v.smtp!.user, from: v.smtp!.from }));
    }).catch(() => toast("Could not load settings", "err"));
  }, [toast]);

  if (!state?.company) return null;
  const p = state.provider;
  const opt = cfg?.providers.find((x) => x.id === provider);
  const savedSame = cfg?.ai?.provider === provider;

  async function post(action: string, payload: Record<string, unknown>, label: string) {
    setBusy(label);
    try {
      const v = await api<SettingsView>("/api/settings", { body: { action, ...payload } });
      setCfg(v);
      setApiKey("");
      setSmtp((s) => ({ ...s, pass: "" }));
      toast(v.detail || "Saved", "ok");
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy(null);
    }
  }

  async function reset() {
    if (!confirm("Delete this company, all agents, tasks and files? This cannot be undone.")) return;
    setBusy("reset");
    try {
      await api("/api/reset", { body: {} });
      toast("Workspace reset", "info");
      router.replace("/setup");
    } catch (e) {
      toast((e as Error).message, "err");
      setBusy(null);
    }
  }

  return (
    <div className="fade-in max-w-[920px]">
      <PageHeader title="Settings" subtitle="AI, email and workspace." />
      <div className="space-y-5">
        <section className="panel p-5">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <Sparkles size={16} className="text-accent-ink" />
            <div className="text-[14px] font-semibold">AI brain</div>
            <span className="ml-auto rounded-full bg-good-2 px-2.5 py-0.5 text-[11.5px] font-semibold text-good">● Online · {p.provider}{p.own ? ` · ${p.model}` : ""}</span>
          </div>
          <p className="mb-3 text-[12.5px] text-muted">Works out of the box. Optionally use your own provider.</p>
          <div className={`mb-4 rounded-xl border px-3.5 py-2.5 text-[12.5px] ${p.houseKeys ? "border-good/30 bg-good-2 text-ink-2" : "border-warn/30 bg-warn-2 text-ink-2"}`}>
            {p.houseKeys
              ? <><b>Fast AI is on</b> · {p.houseKeys} key{p.houseKeys > 1 ? "s" : ""}{p.source === "workspace" ? " (backup)" : ""}</>
              : <><b>On the slow free model.</b> Add a free key below, or GROQ_API_KEY in <code className="font-mono">.env.local</code>.</>}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {(cfg?.providers || []).map((o) => {
              const active = p.providerId === o.id;
              return (
                <button key={o.id} onClick={() => { setProvider(o.id); setModel(cfg?.ai?.provider === o.id ? cfg.ai.model : o.defaultModel); setApiKey(""); }}
                  className={`rounded-xl border p-3 text-left transition ${provider === o.id ? "border-accent bg-accent-2/60 ring-2 ring-accent/20" : "border-line hover:border-accent/40"}`}>
                  <div className="flex items-center gap-2 text-[13px] font-semibold">
                    {o.id === "free" ? <span className="flex h-7 w-7 items-center justify-center rounded-[28%] bg-accent text-white"><Zap size={14} /></span> : <AppIcon id={o.id === "gemini" ? "googlegemini" : o.id} size={28} />} {o.label}
                    {active && <span className="ml-auto flex items-center gap-1 text-[11px] text-good"><Check size={12} /> In use</span>}
                  </div>
                  <div className="mt-1 text-[11.5px] leading-snug text-muted">{BLURB[o.id]}</div>
                </button>
              );
            })}
          </div>

          {opt && (
            <div className="mt-4 rounded-xl border border-line bg-canvas p-4">
              {opt.id === "free" ? (
                <div className="flex flex-wrap items-center gap-3">
                  <div className="text-[12.5px] text-ink-2">No setup needed. All agents use the free shared model.</div>
                  <button className="btn btn-primary sm:ml-auto" disabled={!!busy || p.providerId === "free"} onClick={() => post("ai-reset", {}, "ai")}>
                    {busy === "ai" && <Spinner />} {p.providerId === "free" ? "In use" : "Use free model"}
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {opt.needsKey && (
                    <div>
                      <div className="mb-1 flex items-center justify-between text-[12px] font-semibold text-muted">
                        <span>API key</span>
                        {opt.keyUrl && <a href={opt.keyUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 font-medium text-accent-ink hover:underline">Get a key <ExternalLink size={11} /></a>}
                      </div>
                      <input className="input font-mono" type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)}
                        placeholder={savedSame && cfg?.ai?.keyMasked ? `Saved: ${cfg.ai.keyMasked} (leave empty to keep)` : "Paste your key here"} />
                    </div>
                  )}
                  {!opt.needsKey && opt.keyUrl && (
                    <div className="text-[12px] text-muted">Install from <a className="text-accent-ink hover:underline" href={opt.keyUrl} target="_blank" rel="noreferrer">ollama.com</a>, then run <code className="rounded bg-line-2 px-1">ollama pull {model || opt.defaultModel}</code>.</div>
                  )}
                  <div>
                    <div className="mb-1 text-[12px] font-semibold text-muted">Model</div>
                    <input className="input" list={`models-${opt.id}`} value={model} onChange={(e) => setModel(e.target.value)} placeholder={opt.defaultModel} />
                    <datalist id={`models-${opt.id}`}>{opt.models.map((m) => <option key={m} value={m} />)}</datalist>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button className="btn btn-primary" disabled={!!busy || (opt.needsKey && !apiKey.trim() && !savedSame)} onClick={() => post("ai-save", { provider: opt.id, apiKey, model }, "ai")}>
                      {busy === "ai" ? <Spinner /> : <Check size={14} />} Test & connect
                    </button>
                    <span className="text-[11.5px] text-faint">Stored only on this computer and never sent to the browser.</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        <section className="panel p-5">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <Mail size={16} className="text-accent-ink" />
            <div className="text-[14px] font-semibold">Email</div>
            <span className={`ml-auto rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${p.email === "smtp" ? "bg-good-2 text-good" : "bg-accent-2 text-accent-ink"}`}>{p.email === "smtp" ? `● Sending as ${cfg?.smtp?.user || "your account"}` : "Using your mail app"}</span>
          </div>
          <p className="mb-4 text-[12.5px] text-muted">
            Agents never send anything without your OK. Right now, approved emails open in your own mail app, pre-filled and ready to send. Connect an account to have them sent automatically. For Gmail, use an <a className="text-accent-ink hover:underline" href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">app password</a>.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="text-[12px] font-semibold text-muted">Email address<input className="input mt-1" value={smtp.user} onChange={(e) => setSmtp({ ...smtp, user: e.target.value })} placeholder="you@gmail.com" autoComplete="off" /></label>
            <label className="text-[12px] font-semibold text-muted">App password<input className="input mt-1" type="password" value={smtp.pass} onChange={(e) => setSmtp({ ...smtp, pass: e.target.value })} placeholder={cfg?.smtp?.passSet ? "Saved (leave empty to keep)" : "16-character app password"} autoComplete="new-password" /></label>
            <label className="text-[12px] font-semibold text-muted">Mail server<input className="input mt-1" value={smtp.host} onChange={(e) => setSmtp({ ...smtp, host: e.target.value })} /></label>
            <label className="text-[12px] font-semibold text-muted">Port<input className="input mt-1" type="number" value={smtp.port} onChange={(e) => setSmtp({ ...smtp, port: Number(e.target.value) })} /></label>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn btn-primary" disabled={!!busy || !smtp.user || (!smtp.pass && !cfg?.smtp?.passSet)} onClick={() => post("smtp-save", smtp, "smtp")}>{busy === "smtp" ? <Spinner /> : <Check size={14} />} Test & connect</button>
            {cfg?.smtp && <button className="btn btn-ghost" disabled={!!busy} onClick={() => post("smtp-remove", {}, "smtp-rm")}>Disconnect</button>}
          </div>
        </section>

        <section className="panel p-5">
          <div className="mb-3 text-[14px] font-semibold">Safety rules</div>
          <ul className="space-y-2 text-[13px] text-ink-2">
            <li>• Emails leave the company <b>only</b> after you approve them, and you can edit them first.</li>
            <li>• Agents can only use the tools you enable for them.</li>
            <li>• A quality check reviews every piece of work and can send it back up to 2 times.</li>
            <li>• Web research reads public pages only, and every fact links to its source.</li>
            <li>• Every action is written to the Activity log.</li>
          </ul>
        </section>

        <section className="panel p-5">
          <div className="mb-1 text-[14px] font-semibold">Company</div>
          <div className="text-[13px] text-muted">{state.company.name} · founded by {state.company.founderName}{state.company.founderEmail ? ` (${state.company.founderEmail})` : ""}</div>
          <div className="mt-4 flex items-center justify-between rounded-lg border border-red-200 bg-bad-2/40 px-4 py-3">
            <div><div className="text-[13px] font-medium text-bad">Reset workspace</div><div className="text-[12px] text-muted">Deletes the company and starts over with the AI Co-Founder.</div></div>
            <button className="btn btn-danger" onClick={reset} disabled={!!busy}>{busy === "reset" && <Spinner />} Reset</button>
          </div>
        </section>
      </div>
    </div>
  );
}
