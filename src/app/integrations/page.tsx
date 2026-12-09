"use client";

import { AppIcon } from "@/components/AppIcon";
import { useEffect, useState } from "react";
import { Check, ChevronDown, ExternalLink, KeyRound, MousePointerClick, Plug, Search, X } from "lucide-react";
import { useApp } from "@/components/StateProvider";
import { PageHeader, Spinner } from "@/components/ui";

interface Field { key: string; label: string; type?: string; placeholder?: string; help?: string; optional?: boolean; options?: string[] }
interface OneClick { label: string; ready: boolean; setupUrl: string; env: string[]; needsHttps: boolean }
interface Item { id: string; name: string; category: string; desc: string; does: string[]; fields: Field[]; docs?: string; color: string; connected: boolean; status: string; values: Record<string, string>; via: "oauth" | "manual" | null; oneClick: OneClick | null }

export default function IntegrationsPage() {
  const { api, toast } = useApp();
  const [list, setList] = useState<Item[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("All");
  const [hookUrl, setHookUrl] = useState("");
  const [manual, setManual] = useState(false);

  useEffect(() => {
    fetch("/api/integrations").then((r) => r.json()).then((l: Item[]) => {
      setList(l);
      // coming back from a one-click sign-in
      const sp = new URLSearchParams(window.location.search);
      if (sp.get("connected")) toast(`Connected · ${sp.get("status") || ""}`);
      if (sp.get("error")) {
        toast(sp.get("error")!, "err");
        const i = l.find((x) => x.id === sp.get("open"));
        if (i) { setOpen(i.id); setVals({ ...i.values }); }
      }
      if (sp.toString()) window.history.replaceState(null, "", "/integrations");
    }).catch(() => toast("Couldn't load integrations", "err"));
    setHookUrl(window.location.origin);
  }, [toast]);

  const cats = ["All", ...Array.from(new Set(list.map((i) => i.category)))];
  const shown = list.filter((i) => (cat === "All" || i.category === cat) && `${i.name} ${i.desc}`.toLowerCase().includes(q.toLowerCase()));
  const item = list.find((i) => i.id === open);

  function edit(i: Item) {
    setOpen(i.id);
    setVals({ ...i.values });
    setManual(false);
  }

  function oneClick(i: Item) {
    const extra = i.id === "sheets" ? `?${new URLSearchParams({ url: vals.url || "", asContacts: vals.asContacts || "no" })}` : "";
    window.location.href = `/api/oauth/${i.id}/start${extra}`;
  }

  async function post(action: string, extra: Record<string, unknown> = {}) {
    if (!item) return;
    setBusy(action);
    try {
      const r = await api<{ status?: string; list?: Item[]; chatId?: string; name?: string }>("/api/integrations", { body: { action, id: item.id, values: vals, ...extra } });
      if (r.list) setList(r.list);
      if (action === "connect") { toast(r.status || "Connected"); setOpen(null); }
      if (action === "disconnect") { toast("Disconnected", "info"); setOpen(null); }
      if (action === "detect-telegram" && r.chatId) { setVals((v) => ({ ...v, alertChatId: r.chatId! })); toast(`Found chat with ${r.name || r.chatId}`); }
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy(null);
    }
  }

  const connected = list.filter((i) => i.connected).length;
  return (
    <div className="fade-in">
      <PageHeader title="Connect apps" kicker="Integrations" subtitle={`All free. ${connected} connected.`} />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" /><input className="input pl-8" placeholder="Search apps…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {cats.map((c) => <button key={c} className={`chip ${cat === c ? "chip-active" : ""}`} onClick={() => setCat(c)}>{c}</button>)}
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {shown.map((i) => (
          <button key={i.id} onClick={() => edit(i)} className="panel flex flex-col p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md">
            <div className="flex items-center gap-3">
              <AppIcon id={i.id} size={44} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[14px] font-semibold">{i.name}</div>
                <div className="text-[11.5px] text-faint">{i.category}</div>
              </div>
              {i.connected ? <span className="flex items-center gap-1 rounded-full bg-good-2 px-2 py-0.5 text-[11px] font-semibold text-good"><Check size={11} /> On</span> : i.oneClick?.ready ? <span className="flex items-center gap-1 rounded-full bg-accent-2 px-2 py-0.5 text-[11px] font-semibold text-accent-ink"><MousePointerClick size={11} /> 1-click</span> : <span className="rounded-full bg-line-2 px-2 py-0.5 text-[11px] font-medium text-muted">Connect</span>}
            </div>
            <div className="mt-2 line-clamp-2 text-[12.5px] text-muted">{i.desc}</div>
            {i.connected && i.status && <div className="mt-2 truncate text-[11.5px] text-good">{i.status}</div>}
          </button>
        ))}
      </div>

      {item && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/30 p-0 sm:items-center sm:p-4" onClick={() => setOpen(null)}>
          <div className="fade-in max-h-[92vh] w-full max-w-[520px] overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center gap-3">
              <AppIcon id={item.id} size={44} />
              <div className="min-w-0 flex-1"><div className="text-[15px] font-semibold">{item.name}</div><div className="text-[12px] text-muted">{item.desc}</div></div>
              <button onClick={() => setOpen(null)} className="text-muted hover:text-ink"><X size={18} /></button>
            </div>
            {item.connected && (
              <div className="mb-4 flex items-center gap-2 rounded-xl bg-good-2 px-3 py-2.5 text-[12.5px] text-ink-2">
                <Check size={15} className="shrink-0 text-good" />
                <div className="min-w-0"><b>{item.via === "oauth" ? `Connected with ${item.oneClick?.label}` : "Connected"}</b> · {item.status}</div>
              </div>
            )}
            {(() => {
              const oc = item.oneClick;
              const showOneClick = !!oc?.ready;
              const showFields = !showOneClick || manual;
              return (
                <>
                  {showOneClick && (
                    <div className="mb-3">
                      {item.id === "sheets" && (
                        <div className="mb-3 space-y-3">
                          <label className="block text-[12px] font-semibold text-muted">Google Sheet link
                            <input className="input mt-1 font-mono text-[12.5px]" placeholder="https://docs.google.com/spreadsheets/d/…" value={vals.url || ""} onChange={(e) => setVals({ ...vals, url: e.target.value })} />
                            <span className="mt-0.5 block font-normal text-faint">Just copy it from your browser&apos;s address bar. No need to publish.</span>
                          </label>
                          <label className="block text-[12px] font-semibold text-muted">Import rows as contacts?
                            <select className="input mt-1" value={vals.asContacts || "no"} onChange={(e) => setVals({ ...vals, asContacts: e.target.value })}><option>no</option><option>yes</option></select>
                          </label>
                        </div>
                      )}
                      <button className="btn w-full justify-center text-white" style={{ background: item.color }} disabled={item.id === "sheets" && !vals.url?.trim()} onClick={() => oneClick(item)}>
                        <MousePointerClick size={15} /> {item.connected && item.via === "oauth" ? `Reconnect with ${oc!.label}` : `Connect with ${oc!.label}`}
                      </button>
                      <div className="mt-1.5 text-center text-[11.5px] text-faint">You&apos;ll sign in on {oc!.label}&apos;s own page and press Allow. No keys needed.</div>
                      <button className="mx-auto mt-3 flex items-center gap-1 text-[12px] font-medium text-muted hover:text-ink" onClick={() => setManual((m) => !m)}>
                        <KeyRound size={12} /> {manual ? "Hide" : "Use a key instead"} <ChevronDown size={12} className={manual ? "rotate-180" : ""} />
                      </button>
                    </div>
                  )}
                  {oc && !oc.ready && (
                    <div className="mb-3 rounded-xl border border-line bg-canvas px-3 py-2.5 text-[12px] text-muted">
                      <b className="text-ink-2">One-click Connect isn&apos;t switched on for {oc.label} yet.</b> You can paste the details below for now. App owner: register at{" "}
                      <a href={oc.setupUrl} target="_blank" rel="noreferrer" className="font-medium text-accent-ink hover:underline">{oc.setupUrl.replace(/^https:\/\//, "")}</a>, then add <code className="font-mono">{oc.env.join(", ")}</code> to .env.local and restart (steps in CONNECT-APPS.md).
                    </div>
                  )}
                  {showFields && (
                    <>
                      {item.docs && <a href={item.docs} target="_blank" rel="noreferrer" className="mb-3 inline-flex items-center gap-1 text-[12.5px] font-medium text-accent-ink hover:underline">Where do I get these? <ExternalLink size={11} /></a>}
            <div className="space-y-3">
                {item.fields.map((f) => (
                  <label key={f.key} className="block text-[12px] font-semibold text-muted">
                    {f.label}{f.optional && <span className="font-normal text-faint"> (optional)</span>}
                    {f.type === "select" ? (
                      <select className="input mt-1" value={vals[f.key] || f.options?.[0]} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })}>{f.options?.map((o) => <option key={o}>{o}</option>)}</select>
                    ) : (
                      <div className="mt-1 flex gap-2">
                        <input className="input font-mono text-[12.5px]" type={f.type === "password" ? "password" : "text"} autoComplete="off" placeholder={f.placeholder} value={vals[f.key] || ""} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })} />
                        {item.id === "telegram" && f.key === "alertChatId" && <button type="button" className="btn btn-ghost shrink-0" disabled={!!busy} onClick={() => post("detect-telegram")}>{busy === "detect-telegram" ? <Spinner /> : "Detect"}</button>}
                      </div>
                    )}
                    {f.help && <span className="mt-0.5 block font-normal text-faint">{f.help}</span>}
                  </label>
                ))}
              </div>
                    </>
                  )}
                </>
              );
            })()}
            {item.id === "webhook" && vals.secret && !vals.secret.includes("••") && <div className="mt-3 rounded-lg bg-canvas p-2.5 font-mono text-[11.5px]">POST {hookUrl}/api/hooks/{vals.secret}</div>}
            {item.id === "telegram" && <div className="mt-3 rounded-lg bg-canvas p-2.5 text-[12px] text-muted">Customers message your bot; your customer agent replies.</div>}
            <div className="mt-4 flex flex-wrap gap-2">
              {(!item.oneClick?.ready || manual || (item.id === "sheets" && item.via === "oauth")) && <button className="btn btn-primary" disabled={!!busy} onClick={() => post("connect")}>{busy === "connect" ? <Spinner /> : <Plug size={14} />} {item.id === "sheets" && item.via === "oauth" && !manual ? "Re-import sheet" : "Test & connect"}</button>}
              {item.connected && <button className="btn btn-ghost" disabled={!!busy} onClick={() => confirm(`Disconnect ${item.name}?`) && post("disconnect")}>Disconnect</button>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
