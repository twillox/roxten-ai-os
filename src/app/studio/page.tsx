"use client";

import { useState } from "react";
import { Download, ExternalLink, Globe, Monitor, RotateCcw, Smartphone, Sparkles, Tablet, Trash2, Wand2 } from "lucide-react";
import { useApp } from "@/components/StateProvider";
import { ConnectAI } from "@/components/ConnectAI";
import { ActorAvatar, Empty, PageHeader, Spinner, actorName, timeAgo, useNow } from "@/components/ui";

const IDEAS = [
  "A landing page for our company with hero, menu/products, testimonials, pricing and a contact form",
  "A one-page launch site for our new product with a countdown and email signup",
  "A careers page that explains our AI-first team and how to apply",
];
const CHANGES = ["Make it dark mode", "Add an FAQ section", "Make the hero bolder with a big headline", "Add a pricing table with 3 plans"];
const SIZES = { desktop: { w: "100%", icon: Monitor }, tablet: { w: "768px", icon: Tablet }, mobile: { w: "390px", icon: Smartphone } } as const;

export default function StudioPage() {
  const { state, api, toast } = useApp();
  const now = useNow(15000);
  const [prompt, setPrompt] = useState("");
  const [builderId, setBuilderId] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [change, setChange] = useState("");
  const [size, setSize] = useState<keyof typeof SIZES>("desktop");
  const [busy, setBusy] = useState(false);
  if (!state) return null;

  const sites = state.sites || [];
  const site = sites.find((s) => s.id === selected) || sites[0] || null;
  const building = site?.status === "building";
  const src = site && site.size > 0 ? `/api/studio/${site.id}?t=${site.updatedAt}` : null;

  async function call(body: Record<string, unknown>, okMsg: string) {
    setBusy(true);
    try {
      const r = await api<{ id: string }>("/api/studio", { body });
      if (r?.id) setSelected(r.id);
      toast(okMsg, "ok");
      return true;
    } catch (e) {
      toast((e as Error).message, "err");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function build(p = prompt) {
    if (await call({ action: "build", prompt: p, builderId: builderId || undefined }, "Your agent is designing the site…")) setPrompt("");
  }
  async function revise(r = change) {
    if (!site || !r.trim()) return;
    if (await call({ action: "revise", id: site.id, request: r }, "Applying your change…")) setChange("");
  }

  return (
    <div className="fade-in">
      <PageHeader title="Website builder" kicker="Studio" subtitle="Describe it. Your agent builds it." />
      <div className="mb-5"><ConnectAI /></div>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[360px_minmax(0,1fr)]">
        <div className="space-y-5">
          <section className="panel p-5">
            <div className="mb-2 flex items-center gap-2 text-[14px] font-semibold"><Sparkles size={15} className="text-accent-ink" /> New website</div>
            <textarea className="input min-h-[110px]" value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="e.g. A warm, modern landing page for our bakery with our menu, story, reviews and an order form" />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {IDEAS.map((i) => <button key={i} className="chip text-left" onClick={() => setPrompt(i)}>{i.length > 54 ? i.slice(0, 54) + "…" : i}</button>)}
            </div>
            <label className="mt-3 block text-[12px] font-semibold text-muted">Built by
              <select className="input mt-1" value={builderId} onChange={(e) => setBuilderId(e.target.value)}>
                <option value="">Best agent for the job</option>
                {state.employees.map((e) => <option key={e.id} value={e.id}>{e.name} · {e.role}</option>)}
              </select>
            </label>
            <button className="btn btn-primary mt-3 w-full justify-center" disabled={busy || prompt.trim().length < 8} onClick={() => build()}>
              {busy ? <Spinner /> : <Wand2 size={14} />} Build website
            </button>
          </section>

          <section className="panel p-4">
            <div className="mb-2 px-1 text-[13px] font-semibold">Your websites</div>
            {sites.length === 0 ? <div className="px-1 py-3 text-[12.5px] text-muted">Nothing built yet.</div> : (
              <div className="space-y-1">
                {sites.map((s) => (
                  <button key={s.id} onClick={() => setSelected(s.id)} className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition ${site?.id === s.id ? "bg-accent-2" : "hover:bg-line-2"}`}>
                    <Globe size={15} className="shrink-0 text-accent-ink" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-medium">{s.name}</div>
                      <div className="text-[11.5px] text-muted">{s.status === "building" ? "Building…" : s.status === "failed" ? "Failed" : `${s.versionCount} version${s.versionCount === 1 ? "" : "s"}`} · {timeAgo(s.updatedAt, now)}</div>
                    </div>
                    {s.status === "building" && <Spinner />}
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>

        <section className="panel flex min-h-[640px] min-w-0 flex-col overflow-hidden">
          {!site ? (
            <div className="flex flex-1 items-center justify-center p-6">
              <Empty title="Your agent's canvas" text="Describe a website on the left." />
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
                {site.builderId && <ActorAvatar id={site.builderId} employees={state.employees} size={28} />}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-semibold">{site.name}</div>
                  <div className="truncate text-[11.5px] text-muted">{building ? `${site.builderId ? actorName(site.builderId, state.employees) : "Your agent"} is coding…` : site.builderId ? `Built by ${actorName(site.builderId, state.employees)}` : ""}</div>
                </div>
                <div className="flex rounded-lg border border-line p-0.5">
                  {(Object.keys(SIZES) as (keyof typeof SIZES)[]).map((k) => {
                    const I = SIZES[k].icon;
                    return <button key={k} title={k} onClick={() => setSize(k)} className={`rounded-md p-1.5 ${size === k ? "bg-accent-2 text-accent-ink" : "text-muted hover:text-ink"}`}><I size={14} /></button>;
                  })}
                </div>
                {src && <a className="btn btn-ghost" href={src} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Open</a>}
                {src && <a className="btn btn-ghost" href={`/api/studio/${site.id}?download=1`}><Download size={14} /> Download</a>}
                <button className="btn btn-ghost" title="Delete" onClick={() => confirm(`Delete "${site.name}"?`) && call({ action: "delete", id: site.id }, "Deleted").then(() => setSelected(null))}><Trash2 size={14} /></button>
              </div>

              <div className="relative flex flex-1 justify-center bg-canvas p-3">
                {src ? (
                  <iframe key={src} src={src} title={site.name} sandbox="allow-scripts allow-forms allow-popups" className="h-full min-h-[520px] rounded-lg border border-line bg-white shadow-sm transition-all" style={{ width: SIZES[size].w, maxWidth: "100%" }} />
                ) : site.status === "failed" ? (
                  <div className="m-auto max-w-sm text-center text-[13px] text-bad">{site.error || "Build failed"}<div className="mt-3"><button className="btn btn-primary" onClick={() => build(site.prompt)}>Try again</button></div></div>
                ) : null}
                {building && (
                  <div className="absolute inset-3 flex flex-col items-center justify-center gap-3 rounded-lg bg-white/80 backdrop-blur-sm">
                    <div className="agent-glow flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-white"><Wand2 size={24} /></div>
                    <div className="text-[13.5px] font-semibold">Designing layout, writing copy and coding…</div>
                    <div className="text-[12px] text-muted">This usually takes 30–90 seconds.</div>
                  </div>
                )}
              </div>

              {site.status !== "failed" && (
                <div className="border-t border-line p-4">
                  {site.error && <div className="mb-2 rounded-lg bg-bad-2 px-3 py-2 text-[12px] text-bad">Last change failed: {site.error}</div>}
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input className="input w-full sm:flex-1" value={change} onChange={(e) => setChange(e.target.value)} onKeyDown={(e) => e.key === "Enter" && revise()} placeholder="Ask for a change, e.g. “Use green as the main colour and add a WhatsApp button”" disabled={building} />
                    <button className="btn btn-primary justify-center" disabled={busy || building || !change.trim()} onClick={() => revise()}><Wand2 size={14} /> Apply change</button>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {CHANGES.map((c) => <button key={c} className="chip" disabled={building} onClick={() => revise(c)}>{c}</button>)}
                    {site.versionCount > 1 && <button className="chip" disabled={building} onClick={() => call({ action: "restore", id: site.id, index: 1 }, "Restored the previous version")}><RotateCcw size={12} /> Undo last change</button>}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
