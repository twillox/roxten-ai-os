"use client";

import { useRef, useState } from "react";
import { FileText, Search, Trash2, Upload, X } from "lucide-react";
import { useApp } from "@/components/StateProvider";
import { Empty, Markdown, PageHeader, Spinner, timeAgo, useNow } from "@/components/ui";

type Hit = { docId: string; docTitle: string; chunkId: string; text: string; score: number };

export default function KnowledgePage() {
  const { state, api, toast } = useApp();
  const now = useNow();
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [view, setView] = useState<{ title: string; text: string } | null>(null);
  const [kind, setKind] = useState("all");
  const file = useRef<HTMLInputElement>(null);
  if (!state) return null;

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    for (const f of Array.from(files)) {
      if (!/\.(txt|md|csv|json|html?)$/i.test(f.name) && !f.type.startsWith("text/")) {
        toast(`${f.name}: only text files (.txt, .md, .csv, .json, .html) are supported — paste other content below`, "err");
        continue;
      }
      if (f.size > 2_000_000) {
        toast(`${f.name} is larger than 2 MB`, "err");
        continue;
      }
      try {
        let content = await f.text();
        if (/\.html?$/i.test(f.name)) content = content.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ").replace(/\s{2,}/g, " ");
        const r = await api<{ chunks: number }>("/api/knowledge", { body: { title: f.name.replace(/\.[^.]+$/, ""), text: content } });
        toast(`${f.name} added. Your team can use it now.`);
      } catch (e) {
        toast((e as Error).message, "err");
      }
    }
    if (file.current) file.current.value = "";
  }

  async function save() {
    setSaving(true);
    try {
      const r = await api<{ chunks: number }>("/api/knowledge", { body: { title: title || "Note", text } });
      toast("Saved. Your whole team can use it now.");
      setTitle("");
      setText("");
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setSaving(false);
    }
  }

  async function search(e?: React.FormEvent) {
    e?.preventDefault();
    if (!q.trim()) { setHits(null); return; }
    setSearching(true);
    try {
      const r = await api<{ hits: Hit[] }>(`/api/knowledge?q=${encodeURIComponent(q)}`);
      setHits(r.hits);
    } catch (err) {
      toast((err as Error).message, "err");
    } finally {
      setSearching(false);
    }
  }

  async function open(id: string) {
    try {
      setView(await api<{ title: string; text: string }>(`/api/knowledge?doc=${id}`));
    } catch (e) {
      toast((e as Error).message, "err");
    }
  }

  async function del(id: string, t: string) {
    if (!confirm(`Delete "${t}" from your company files?`)) return;
    try {
      await api(`/api/knowledge?id=${id}`, { method: "DELETE" });
      toast("Document deleted", "info");
    } catch (e) {
      toast((e as Error).message, "err");
    }
  }

  const docs = state.docs.filter((d) => kind === "all" || d.kind === kind);

  return (
    <div className="fade-in">
      <PageHeader title="Company files" subtitle="What your agents know about your business." />
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] gap-5">
        <div className="space-y-5">
          <form onSubmit={search} className="panel flex items-center gap-2 p-2">
            <Search size={16} className="ml-2 text-faint" />
            <input className="h-9 flex-1 text-[13.5px] outline-none" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your files, e.g. “prices” or “brand voice”" />
            {hits && <button type="button" className="text-faint hover:text-ink" onClick={() => { setHits(null); setQ(""); }}><X size={15} /></button>}
            <button className="btn btn-primary" disabled={searching}>{searching ? <Spinner /> : "Search"}</button>
          </form>

          {hits && (
            <div className="panel">
              <div className="border-b border-line px-5 py-3 text-[13.5px] font-semibold">{hits.length} result{hits.length === 1 ? "" : "s"} found</div>
              {hits.length === 0 ? <div className="p-6 text-[13px] text-muted">Nothing matched. Try different words.</div> : (
                <div className="divide-y divide-line">
                  {hits.map((h, i) => (
                    <div key={h.chunkId} className="px-5 py-3.5">
                      <div className="mb-1 flex items-center gap-2 text-[12px]">
                        <span className="rounded bg-accent-2 px-1.5 py-0.5 font-semibold text-accent-ink">S{i + 1}</span>
                        <button className="font-medium text-ink hover:text-accent-ink" onClick={() => open(h.docId)}>{h.docTitle}</button>
                        <span className="ml-auto text-faint">match</span>
                      </div>
                      <div className="whitespace-pre-line text-[12.5px] leading-relaxed text-ink-2">{h.text.slice(0, 500)}{h.text.length > 500 ? "…" : ""}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {[["all", "All"], ["upload", "My files"], ["blueprint", "Business plan"], ["deliverable", "Team results"]].map(([k, l]) => (
              <button key={k} onClick={() => setKind(k)} className={`chip ${kind === k ? "chip-active" : ""}`}>{l}</button>
            ))}
          </div>
          {docs.length === 0 ? <Empty title="No documents" text="Upload company documents so your employees know your products, prices, policies and brand." /> : (
            <div className="panel divide-y divide-line">
              {docs.map((d) => (
                <div key={d.id} className="group flex items-start gap-3 px-5 py-3.5">
                  <FileText size={16} className="mt-0.5 text-faint" />
                  <button className="min-w-0 flex-1 text-left" onClick={() => open(d.id)}>
                    <div className="truncate text-[13.5px] font-medium hover:text-accent-ink">{d.title}</div>
                    <div className="line-clamp-1 text-[12px] text-muted">{d.preview}</div>
                    <div className="mt-0.5 text-[11.5px] text-faint">{d.kind === "deliverable" ? "Team result" : d.kind === "blueprint" ? "Business plan" : "File"} · added {timeAgo(d.createdAt, now)}</div>
                  </button>
                  <button className="text-faint opacity-0 hover:text-bad group-hover:opacity-100" onClick={() => del(d.id, d.title)} title="Delete"><Trash2 size={14} /></button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="panel p-5">
            <div className="mb-3 text-[15px] font-semibold">Add a file</div>
            <button className="flex w-full flex-col items-center gap-1.5 rounded-lg border border-dashed border-line py-6 text-[13px] text-muted hover:bg-canvas" onClick={() => file.current?.click()}
              onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void onFiles(e.dataTransfer.files); }}>
              <Upload size={18} />
              Drop or choose files
              <span className="text-[11.5px] text-faint">.txt .md .csv .json .html — up to 2 MB</span>
            </button>
            <input ref={file} type="file" multiple accept=".txt,.md,.csv,.json,.html,.htm,text/*" className="hidden" onChange={(e) => void onFiles(e.target.files)} />
            <div className="my-4 flex items-center gap-2 text-[11px] text-faint"><div className="h-px flex-1 bg-line" />or paste text<div className="h-px flex-1 bg-line" /></div>
            <input className="input mb-2" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title, e.g. Pricing & Products" />
            <textarea className="input min-h-[160px] text-[13px]" value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste policies, product info, brand guidelines, customer FAQs…" />
            <button className="btn btn-primary mt-2 w-full justify-center" onClick={save} disabled={saving || !text.trim()}>{saving && <Spinner />} Save file</button>
          </div>
          <div className="panel p-5 text-[12.5px] text-muted">
            <div className="mb-1 font-semibold text-ink">How it works</div>
            When your team works on a task, they first look up the relevant parts of these files and tell you which files they used. Your files stay inside your workspace.
          </div>
        </div>
      </div>

      {view && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-8" onClick={() => setView(null)}>
          <div className="panel fade-in flex max-h-[85vh] w-full max-w-[820px] flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-line px-6 py-3.5">
              <div className="text-[15px] font-semibold">{view.title}</div>
              <button onClick={() => setView(null)} className="text-faint hover:text-ink"><X size={16} /></button>
            </div>
            <div className="overflow-y-auto p-6"><Markdown text={view.text} /></div>
          </div>
        </div>
      )}
    </div>
  );
}
