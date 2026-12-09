"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Archive, BarChart3, Bot, Check, Clock, Mail, PenLine, RefreshCw, Send, ShieldCheck, Sparkles, X } from "lucide-react";
import { useApp } from "@/components/StateProvider";
import { Empty, Markdown, Spinner, timeAgo, useNow } from "@/components/ui";
import type { InboxEmail } from "@/lib/types";

const CATS = ["customer question", "sales lead", "booking", "complaint", "invoice/finance", "partnership", "newsletter/promo", "personal", "spam", "other"];
/** Categories the AI is allowed to answer alone. Money, complaints and personal mail always wait. */
const AUTO_OK = ["customer question", "booking", "sales lead", "other"];
const PRI: Record<string, string> = { high: "bg-bad-2 text-bad", medium: "bg-warn-2 text-warn", low: "bg-line-2 text-muted" };
const SENT: Record<string, string> = { positive: "😊", neutral: "😐", negative: "😟" };

const MODES = [
  { id: "smart", title: "Smart", tag: "Recommended", text: "AI answers simple emails. The rest wait for your OK." },
  { id: "draft", title: "Ask me first", tag: "", text: "AI writes every reply. You press send." },
  { id: "off", title: "Off", tag: "", text: "AI only sorts your inbox." },
] as const;

export default function EmailPage() {
  const { state, api, toast } = useApp();
  const now = useNow(10000);
  const [sel, setSel] = useState<string | null>(null);
  const [full, setFull] = useState<InboxEmail | null>(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState("needs reply");
  const [report, setReport] = useState("");

  const inbox = state?.inbox || [];
  const connected = !!state?.integrations.some((i) => i.id === "email");
  const meta = state?.inboxMeta;
  const cur = inbox.find((e) => e.id === sel) || null;

  useEffect(() => {
    if (!sel) { setFull(null); return; }
    void api<InboxEmail>("/api/inbox", { body: { action: "get", id: sel } }).then((e) => { setFull(e); setReply(e.reply || ""); }).catch(() => undefined);
  }, [sel, cur?.reply, cur?.status, api]);

  // Live: if the last check is old when the page opens, check right away (the server also checks every minute).
  useEffect(() => {
    if (connected && meta && Date.now() - (meta.lastSync || 0) > 90_000) void api("/api/inbox", { body: { action: "sync" } }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected]);

  // JARVIS can switch the list while it explains ("here are your important emails").
  useEffect(() => {
    const on = (ev: Event) => setFilter((ev as CustomEvent<string>).detail || "needs reply");
    window.addEventListener("rox-email-filter", on);
    return () => window.removeEventListener("rox-email-filter", on);
  }, []);

  if (!state || !meta) return null;

  async function act<T>(action: string, extra: Record<string, unknown> = {}, msg?: string) {
    setBusy(action);
    try {
      const r = await api<T>("/api/inbox", { body: { action, ...extra } });
      if (msg) toast(msg);
      return r;
    } catch (e) {
      toast((e as Error).message, "err");
      return null;
    } finally {
      setBusy(null);
    }
  }

  const pendingIds = new Set(state.approvals.filter((a) => a.status === "pending").map((a) => a.id));
  const queue = inbox.filter((e) => e.approvalId && pendingIds.has(e.approvalId));

  async function decide(e: { id: string; approvalId: string | null }, decision: "approve" | "reject", body?: string) {
    if (!e.approvalId) return;
    setBusy(`${decision}-${e.id}`);
    try {
      const r = await api<{ result: string; mailto?: string }>(`/api/approvals/${e.approvalId}`, { body: { decision, edits: body !== undefined ? { body } : undefined } });
      toast(decision === "approve" ? r.result || "Sent" : "Skipped. Nothing was sent.");
      if (r.mailto) window.location.href = r.mailto;
    } catch (err) {
      toast((err as Error).message, "err");
    } finally {
      setBusy(null);
    }
  }

  const active = inbox.filter((e) => e.status !== "archived");
  const counts = {
    needs: active.filter((e) => e.analysis?.needsReply && e.status !== "replied").length,
    high: active.filter((e) => e.analysis?.priority === "high").length,
    ai: inbox.filter((e) => e.repliedBy === "ai").length,
  };
  const list = active.filter((e) => filter === "all" || (filter === "needs reply" ? e.analysis?.needsReply && e.status !== "replied" : filter === "high" ? e.analysis?.priority === "high" : e.analysis?.category === filter));
  const account = state.integrations.find((i) => i.id === "email")?.status || "";
  const mode = meta.autoReply === "send" ? "smart" : meta.autoReply;

  if (!connected) return (
    <div className="fade-in">
      <h1 className="mb-6 text-[32px] font-bold">Email</h1>
      <Empty title="Connect your inbox" text="Your agents sort and answer your email." action={<Link href="/integrations" className="btn btn-primary"><Mail size={14} /> Connect email</Link>} />
    </div>
  );

  return (
    <div className="fade-in">
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[32px] font-bold leading-none sm:text-[36px]">Email</h1>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-muted">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-good-2 px-2.5 py-1 font-semibold text-good">
              <span className="relative flex h-2 w-2"><span className="absolute inset-0 animate-ping rounded-full bg-good opacity-60" /><span className="relative h-2 w-2 rounded-full bg-good" /></span>
              Live
            </span>
            <span>Checked {meta.lastSync ? timeAgo(meta.lastSync, now) : "just now"} · new mail shows up on its own</span>
          </div>
          {account && <div className="mt-1 truncate text-[12px] text-faint">{account.split(" · ")[0]}</div>}
        </div>
        <div className="flex items-center gap-2">
          <button className="btn btn-ghost" disabled={!!busy} onClick={async () => { const r = await act<{ report: string }>("report", {}, "Report saved to Company files"); if (r) setReport(r.report); }}>{busy === "report" ? <Spinner /> : <BarChart3 size={14} />} Weekly report</button>
          <button className="btn btn-ghost h-10 w-10 justify-center p-0" title="Check now" disabled={!!busy} onClick={async () => { const r = await act<{ added: number }>("sync"); if (r) toast(r.added ? `${r.added} new email${r.added > 1 ? "s" : ""}` : "No new email"); }}>{busy === "sync" ? <Spinner /> : <RefreshCw size={15} />}</button>
        </div>
      </div>
      {meta.error && <div className="mb-4 rounded-xl bg-bad-2 px-4 py-2.5 text-[13px] text-bad">Last check failed: {meta.error}</div>}

      {/* Stats */}
      <div data-tour="email-stats" className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {([
          ["Need a reply", counts.needs, Mail, "text-ink", "email-needs"],
          ["Important", counts.high, Sparkles, "text-bad", "email-important-count"],
          ["Waiting for your OK", queue.length, Clock, "text-warn", "email-waiting"],
          ["Answered by AI", counts.ai, Bot, "text-good", "email-ai"],
        ] as const).map(([l, n, Icon, tint, tour]) => (
          <div key={l} data-tour={tour} className="panel flex items-center gap-3 p-4">
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-line-2 ${tint}`}><Icon size={18} /></span>
            <div className="min-w-0"><div className="text-[24px] font-bold leading-none">{n}</div><div className="mt-1 truncate text-[12.5px] text-muted">{l}</div></div>
          </div>
        ))}
      </div>

      {/* Waiting for your OK */}
      <section data-tour="email-queue" className="panel mb-5 p-5">
        <div className="mb-3 flex items-center gap-2">
          <Clock size={16} className="text-warn" />
          <h2 className="text-[15px] font-semibold">Waiting for your OK</h2>
          <span className="rounded-full bg-line-2 px-2 text-[12px] font-semibold">{queue.length}</span>
        </div>
        {queue.length === 0 ? (
          <div className="rounded-xl bg-line-2/60 px-4 py-3 text-[13px] text-muted">Nothing waiting. Replies the AI isn&apos;t sure about will show up here.</div>
        ) : (
          <div className="space-y-2">
            {queue.map((e) => (
              <div key={e.id} className="rounded-xl border border-line p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-[13.5px] font-semibold">{e.fromName}</span>
                  {e.analysis && <span className={`rounded px-1.5 text-[10.5px] font-semibold ${PRI[e.analysis.priority]}`}>{e.analysis.category}</span>}
                  <span className="ml-auto text-[11.5px] text-faint">{timeAgo(e.date, now)}</span>
                </div>
                <div className="truncate text-[12.5px] text-muted">{e.subject}</div>
                <div className="mt-2 line-clamp-2 rounded-lg bg-line-2/60 px-3 py-2 text-[12.5px] text-ink-2">{e.reply}</div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button className="btn btn-primary h-8" disabled={!!busy} onClick={() => void decide(e, "approve")}>{busy === `approve-${e.id}` ? <Spinner /> : <Send size={13} />} Send</button>
                  <button className="btn btn-ghost h-8" onClick={() => setSel(e.id)}><PenLine size={13} /> Edit</button>
                  <button className="btn btn-ghost h-8" disabled={!!busy} onClick={() => void decide(e, "reject")}><X size={13} /> Skip</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Auto-reply */}
      <section data-tour="email-autoreply" className="panel mb-5 p-5">
        <div className="mb-4 flex items-center gap-2">
          <Bot size={16} className="text-accent-ink" />
          <h2 className="text-[15px] font-semibold">Auto-reply</h2>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {MODES.map((m) => (
            <button key={m.id} onClick={() => act("settings", { meta: { autoReply: m.id } }, m.id === "off" ? "Auto-reply off" : m.id === "draft" ? "Every reply will wait for your OK" : "Smart replies on")}
              className={`rounded-xl border p-3.5 text-left transition ${mode === m.id ? "border-ink bg-ink text-white" : "border-line hover:border-ink/40"}`}>
              <div className="flex items-center gap-2 text-[14px] font-semibold">
                {mode === m.id ? <Check size={15} /> : <span className="h-[15px] w-[15px] rounded-full border border-line" />}
                {m.title}
                {m.tag && <span className={`ml-auto rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${mode === m.id ? "bg-white/15" : "bg-accent-2 text-accent-ink"}`}>{m.tag}</span>}
              </div>
              <div className={`mt-1 text-[12.5px] ${mode === m.id ? "text-white/75" : "text-muted"}`}>{m.text}</div>
            </button>
          ))}
        </div>

        {mode === "smart" && (
          <div className="mt-4 border-t border-line pt-4">
            <div className="mb-2 text-[13px] font-semibold">AI can answer these on its own</div>
            <div className="flex flex-wrap gap-1.5">
              {AUTO_OK.map((c) => <button key={c} className={`chip ${meta.categories.includes(c) ? "chip-active" : ""}`} onClick={() => act("settings", { meta: { categories: meta.categories.includes(c) ? meta.categories.filter((x) => x !== c) : [...meta.categories, c] } })}>{meta.categories.includes(c) && <Check size={12} />}{c}</button>)}
            </div>
            <div className="mt-2.5 flex items-start gap-1.5 text-[12.5px] text-muted"><ShieldCheck size={14} className="mt-px shrink-0 text-good" /> Complaints, money, partnerships, urgent or upset emails always wait for you.</div>
          </div>
        )}

        {mode !== "off" && (
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <span className="text-[13px] font-semibold">Who replies</span>
            <select className="input h-9 w-auto min-w-[240px]" value={meta.agentId || ""} onChange={(e) => act("settings", { meta: { agentId: e.target.value || null } }, "Saved")}>
              <option value="">Best agent for each email</option>
              {state.employees.map((e) => <option key={e.id} value={e.id}>{e.name} · {e.role}</option>)}
            </select>
          </div>
        )}
      </section>

      {report && <section className="panel mb-5 p-5"><div className="mb-2 flex justify-between"><div className="text-[14px] font-semibold">Inbox report</div><button className="text-[12px] text-muted" onClick={() => setReport("")}>Close</button></div><Markdown text={report} /></section>}

      {/* Inbox */}
      <div className="no-scrollbar mb-3 flex gap-1.5 overflow-x-auto">
        {["needs reply", "high", "all", ...CATS].map((f) => <button key={f} className={`chip shrink-0 ${filter === f ? "chip-active" : ""}`} onClick={() => setFilter(f)}>{f === "high" ? "important" : f}</button>)}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
        <div data-tour="email-list" className="panel max-h-[calc(100dvh-200px)] min-h-[300px] overflow-y-auto p-1.5">
          {list.length === 0 ? <div className="p-6 text-center text-[13px] text-muted">Nothing here right now.</div> : list.map((e) => (
            <button key={e.id} data-tour={e.analysis?.priority === "high" ? "email-important" : undefined} onClick={() => setSel(e.id)} className={`block w-full rounded-xl p-3 text-left ${sel === e.id ? "bg-accent-2" : "hover:bg-line-2"}`}>
              <div className="flex items-center gap-2">
                <span className="truncate text-[13px] font-semibold">{e.fromName}</span>
                {e.analysis?.priority === "high" && <span className={`rounded px-1.5 text-[10.5px] font-semibold ${PRI.high}`}>important</span>}
                {e.status === "replied" && <span className="rounded bg-good-2 px-1.5 text-[10.5px] font-semibold text-good">{e.repliedBy === "ai" ? "AI replied" : "replied"}</span>}
                {e.status === "drafted" && <span className="rounded bg-warn-2 px-1.5 text-[10.5px] font-semibold text-warn">needs OK</span>}
                <span className="ml-auto shrink-0 text-[11px] text-faint">{timeAgo(e.date, now)}</span>
              </div>
              <div className="truncate text-[12.5px]">{e.subject}</div>
              <div className="truncate text-[12px] text-muted">{e.analysis ? `${SENT[e.analysis.sentiment]} ${e.analysis.summary}` : e.snippet}</div>
            </button>
          ))}
        </div>

        <div className="panel min-w-0 p-5">
          {!cur ? <div className="py-20 text-center text-[13px] text-muted">Pick an email to read it and reply.</div> : (
            <>
              <div className="text-[16px] font-semibold">{cur.subject}</div>
              <div className="mb-3 text-[12.5px] text-muted">{cur.fromName} &lt;{cur.from}&gt; · {new Date(cur.date).toLocaleString()}</div>
              {cur.analysis && (
                <div className="mb-3 rounded-xl bg-accent-2/50 p-3 text-[12.5px]">
                  <div className="mb-1 flex items-center gap-1.5 font-semibold text-accent-ink"><Sparkles size={13} /> In short</div>
                  <div>{cur.analysis.summary}</div>
                  <div className="mt-1 text-muted">{cur.analysis.category} · {cur.analysis.priority} priority · next: {cur.analysis.action}</div>
                </div>
              )}
              <div className="mb-4 max-h-[260px] overflow-y-auto whitespace-pre-wrap rounded-xl border border-line p-3 text-[13px] text-ink-2">{full?.text || cur.snippet}</div>
              <div className="mb-1 flex items-center justify-between"><div className="text-[13px] font-semibold">Reply</div><button className="btn btn-ghost h-8" disabled={!!busy} onClick={async () => { const r = await act<InboxEmail>("draft", { id: cur.id }); if (r) setReply(r.reply); }}>{busy === "draft" ? <Spinner /> : <Sparkles size={13} />} Write with AI</button></div>
              <textarea className="input min-h-[150px] text-[13px]" value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write a reply, or let your AI agent draft one…" />
              <div className="mt-2 flex flex-wrap gap-2">
                <button className="btn btn-primary" disabled={!!busy || !reply.trim()} onClick={async () => {
                  if (cur.approvalId && pendingIds.has(cur.approvalId)) { await decide(cur, "approve", reply); return; }
                  const r = await act<{ detail: string; mailto?: string }>("send", { id: cur.id, body: reply });
                  if (r) { toast(r.detail); if (r.mailto) window.location.href = r.mailto; }
                }}>{busy === "send" || busy === `approve-${cur.id}` ? <Spinner /> : <Send size={14} />} Send reply</button>
                <button className="btn btn-ghost" disabled={!!busy} onClick={() => { void act("archive", { id: cur.id }, "Archived"); setSel(null); }}><Archive size={14} /> Archive</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
