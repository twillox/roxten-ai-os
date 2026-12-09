"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CalendarRange, Copy, Mail, Megaphone, Search, Send, Swords, Trash2, Image as ImageIcon, Wand2 } from "lucide-react";
import { useApp } from "@/components/StateProvider";
import { ConnectAI } from "@/components/ConnectAI";
import { ActorAvatar, Empty, Markdown, PageHeader, Spinner, actorName, timeAgo, useNow } from "@/components/ui";
import type { Campaign } from "@/lib/types";

const TOOLS: { kind: Campaign["kind"]; title: string; desc: string; icon: typeof Mail; color: string; example: string }[] = [
  { kind: "content_calendar", title: "Content calendar", desc: "2 weeks of posts for Instagram, Facebook, LinkedIn & WhatsApp", icon: CalendarRange, color: "#db2777", example: "Festive season promotion focused on our bestsellers" },
  { kind: "email_campaign", title: "Email campaign", desc: "Write it, then send it to your contacts", icon: Mail, color: "#f0541a", example: "20% off this weekend for returning customers" },
  { kind: "social_post", title: "Social post", desc: "One post, 3 captions, hashtags and an image idea", icon: ImageIcon, color: "#ea580c", example: "Announce our new product launching Friday" },
  { kind: "ad_copy", title: "Ad copy (A/B)", desc: "Google & Meta ad variants with targeting", icon: Megaphone, color: "#16a34a", example: "Get more first-time customers within 5 km" },
  { kind: "seo_audit", title: "SEO audit", desc: "Checks your website and gives a fix list", icon: Search, color: "#0891b2", example: "https://yourwebsite.com" },
  { kind: "competitor", title: "Competitor research", desc: "Where competitors are weak and how to win", icon: Swords, color: "#7c3aed", example: "Compare us with the top 3 competitors in our city" },
];

export default function MarketingPage() {
  const { state, api, toast } = useApp();
  const now = useNow(15000);
  const [kind, setKind] = useState<Campaign["kind"]>("content_calendar");
  const [brief, setBrief] = useState("");
  const [agentId, setAgentId] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [aud, setAud] = useState<Record<string, number>>({});
  const [audience, setAudience] = useState("subscribed");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");

  const campaigns = state?.campaigns || [];
  const cur = campaigns.find((c) => c.id === sel) || campaigns[0] || null;
  useEffect(() => { fetch("/api/marketing").then((r) => r.json()).then(setAud).catch(() => undefined); }, [state?.contacts.length]);
  useEffect(() => { if (cur?.email) { setSubject(cur.email.subject); setBody(cur.email.body); } }, [cur?.id, cur?.email?.subject]);
  if (!state) return null;
  const tool = TOOLS.find((t) => t.kind === kind)!;
  const smtp = state.provider.email === "smtp";

  async function create() {
    setBusy("create");
    try {
      const r = await api<{ id: string }>("/api/marketing", { body: { action: "create", kind, brief, agentId: agentId || undefined } });
      setSel(r.id);
      setBrief("");
      toast("Your marketing agent is on it…");
    } catch (e) { toast((e as Error).message, "err"); } finally { setBusy(null); }
  }
  async function send() {
    if (!cur) return;
    if (!confirm(`Send "${subject}" to ${aud[audience] || 0} contacts now?`)) return;
    setBusy("send");
    try { await api("/api/marketing", { body: { action: "send", id: cur.id, audience, subject, body } }); toast("Sending… progress shows below"); } catch (e) { toast((e as Error).message, "err"); } finally { setBusy(null); }
  }

  return (
    <div className="fade-in">
      <PageHeader title="Marketing" kicker="Get more customers" subtitle="Posts, emails and campaigns, written for you." />
      <div className="mb-5"><ConnectAI /></div>
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {TOOLS.map((t) => (
          <button key={t.kind} onClick={() => setKind(t.kind)} className={`panel p-3.5 text-left transition hover:-translate-y-0.5 ${kind === t.kind ? "ring-2 ring-accent" : ""}`}>
            <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl text-white" style={{ background: t.color }}><t.icon size={17} /></div>
            <div className="text-[13.5px] font-semibold">{t.title}</div>
            <div className="text-[11.5px] leading-snug text-muted">{t.desc}</div>
          </button>
        ))}
      </div>

      <section className="panel mb-5 p-4">
        <div className="mb-2 text-[14px] font-semibold">{tool.title}</div>
        <div className="flex flex-col gap-2 lg:flex-row">
          <input className="input flex-1" value={brief} onChange={(e) => setBrief(e.target.value)} onKeyDown={(e) => e.key === "Enter" && brief.trim().length > 3 && create()} placeholder={`e.g. ${tool.example}`} />
          <select className="input lg:w-56" value={agentId} onChange={(e) => setAgentId(e.target.value)}>
            <option value="">Best marketing agent</option>
            {state.employees.filter((e) => e.kind !== "external").map((e) => <option key={e.id} value={e.id}>{e.name} · {e.role}</option>)}
          </select>
          <button className="btn btn-primary justify-center" disabled={!!busy || brief.trim().length < 4} onClick={create}>{busy === "create" ? <Spinner /> : <Wand2 size={14} />} Create</button>
        </div>
      </section>

      {campaigns.length === 0 ? <Empty title="No marketing work yet" text="Pick a tool above and write a one-line brief. Results are saved to Company files automatically." /> : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
          <div className="panel max-h-[calc(100dvh-200px)] min-h-[300px] overflow-y-auto p-1.5">
            {campaigns.map((c) => (
              <button key={c.id} onClick={() => setSel(c.id)} className={`block w-full rounded-xl p-2.5 text-left ${cur?.id === c.id ? "bg-accent-2" : "hover:bg-line-2"}`}>
                <div className="flex items-center gap-1.5"><span className="truncate text-[13px] font-medium">{c.title}</span>{c.status === "working" && <Spinner />}</div>
                <div className="text-[11.5px] text-muted">{TOOLS.find((t) => t.kind === c.kind)?.title} · {c.status} · {timeAgo(c.createdAt, now)}</div>
              </button>
            ))}
          </div>
          {cur && (
            <div className="panel min-w-0 p-5">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                {cur.agentId && <ActorAvatar id={cur.agentId} employees={state.employees} size={28} />}
                <div className="min-w-0 flex-1"><div className="truncate text-[15px] font-semibold">{cur.title}</div><div className="text-[12px] text-muted">{TOOLS.find((t) => t.kind === cur.kind)?.title}{cur.agentId ? ` · by ${actorName(cur.agentId, state.employees)}` : ""}</div></div>
                {cur.output && <button className="btn btn-ghost h-8" onClick={() => { void navigator.clipboard.writeText(cur.email ? `${subject}\n\n${body}` : cur.output); toast("Copied"); }}><Copy size={13} /> Copy</button>}
                <button className="btn btn-ghost h-8" onClick={() => confirm("Delete?") && api("/api/marketing", { body: { action: "delete", id: cur.id } }).then(() => setSel(null))}><Trash2 size={13} /></button>
              </div>
              {cur.status === "working" && !cur.email?.recipients && <div className="flex items-center gap-2 py-16 text-[13px] text-muted"><Spinner /> Working on it. Usually under a minute.</div>}
              {cur.status === "failed" && <div className="rounded-lg bg-bad-2 p-3 text-[13px] text-bad">{cur.error}</div>}
              {cur.email ? (
                <div className="space-y-3">
                  <label className="block text-[12px] font-semibold text-muted">Subject<input className="input mt-1" value={subject} onChange={(e) => setSubject(e.target.value)} disabled={cur.status === "sent"} /></label>
                  <label className="block text-[12px] font-semibold text-muted">Email (use {"{{name}}"} for the first name)<textarea className="input mt-1 min-h-[240px] text-[13px]" value={body} onChange={(e) => setBody(e.target.value)} disabled={cur.status === "sent"} /></label>
                  {cur.email.recipients > 0 && <div className="rounded-lg bg-canvas p-3 text-[13px]">Sent {cur.email.sent} / {cur.email.recipients}{cur.email.failed ? ` · ${cur.email.failed} failed` : ""}{cur.email.sentAt ? ` · finished ${timeAgo(cur.email.sentAt, now)}` : " · sending…"}</div>}
                  {cur.status === "ready" && (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line p-3">
                      <span className="text-[12.5px] font-semibold">Send to</span>
                      <select className="input w-auto" value={audience} onChange={(e) => setAudience(e.target.value)}>
                        {["subscribed", "customer", "lead", "all"].map((a) => <option key={a} value={a}>{a} ({aud[a] ?? 0})</option>)}
                      </select>
                      {smtp ? <button className="btn btn-primary" disabled={!!busy || !aud[audience]} onClick={send}>{busy === "send" ? <Spinner /> : <Send size={14} />} Send campaign</button>
                        : <Link href="/integrations" className="btn btn-primary">Connect email to send</Link>}
                      <span className="text-[11.5px] text-faint">Unsubscribe link included.</span>
                    </div>
                  )}
                </div>
              ) : cur.output ? <Markdown text={cur.output} /> : null}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
