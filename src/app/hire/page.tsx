"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Building2, Check, Globe, MessageSquare, Phone, Sparkles, UserPlus } from "lucide-react";
import { useApp } from "@/components/StateProvider";
import { Avatar, PageHeader, Spinner, Typing } from "@/components/ui";
import { ROLE_TEMPLATES } from "@/lib/roles";
import { STANDARDS } from "@/lib/standards";
import type { Candidate } from "@/lib/types";

type Msg = { role: "user" | "assistant"; content: string };

const QUESTIONS = ["What can you do for us?", "What would you do in your first week?", "How would you grow our sales?"];

function InternalHire() {
  const { api, toast, state } = useApp();
  const router = useRouter();
  const [role, setRole] = useState("Social Media Manager");
  const [desc, setDesc] = useState("");
  const [dept, setDept] = useState("All");
  const [cands, setCands] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState<Candidate | null>(null);
  const [chats, setChats] = useState<Record<string, Msg[]>>({});
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [hiring, setHiring] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const history = active ? chats[active.id] || [] : [];

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [history.length, thinking]);

  async function generate() {
    if (!role.trim()) return;
    setLoading(true);
    setCands([]);
    setActive(null);
    setChats({});
    try {
      const r = await api<{ candidates: Candidate[] }>("/api/hire", { body: { action: "candidates", role, description: desc } });
      setCands(r.candidates);
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setLoading(false);
    }
  }

  async function ask(q: string) {
    if (!active || !q.trim() || thinking) return;
    const h: Msg[] = [...history, { role: "user", content: q.trim() }];
    setChats((c) => ({ ...c, [active.id]: h }));
    setInput("");
    setThinking(true);
    try {
      const r = await api<{ reply: string }>("/api/hire", { body: { action: "interview", candidate: active, history, message: q.trim() } });
      setChats((c) => ({ ...c, [active.id]: [...h, { role: "assistant", content: r.reply }] }));
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setThinking(false);
    }
  }

  async function hire(c: Candidate) {
    setHiring(true);
    try {
      const emp = await api<{ id: string; name: string }>("/api/hire", { body: { action: "hire", candidate: c } });
      toast(`AI agent ${emp.name} is deployed and ready`);
      router.push(`/employees/${emp.id}`);
    } catch (e) {
      toast((e as Error).message, "err");
      setHiring(false);
    }
  }

  const depts = ["All", ...Array.from(new Set(ROLE_TEMPLATES.map((r) => r.department)))];
  const templates = ROLE_TEMPLATES.filter((r) => dept === "All" || r.department === dept);
  const [adding, setAdding] = useState<string | null>(null);

  async function addPreset(r: string) {
    setAdding(r);
    try {
      const emp = await api<{ id: string; name: string }>("/api/hire", { body: { action: "preset", role: r } });
      toast(`${emp.name} joined your team. You can rename or change anything.`);
      router.push(`/employees/${emp.id}`);
    } catch (e) {
      toast((e as Error).message, "err");
      setAdding(null);
    }
  }

  return (
    <div className="fade-in">
      <PageHeader title="Add an agent" kicker="Grow your team" subtitle="Ready to work in one click. Change anything later." />

      <div className="mb-4 flex flex-wrap gap-1.5">
        {depts.map((d) => (
          <button key={d} onClick={() => setDept(d)} className={`chip ${dept === d ? "chip-active" : ""}`}>{d}</button>
        ))}
      </div>
      <div className="stagger mb-10 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {templates.map((t, i) => {
          const onTeam = state?.employees.filter((e) => e.role === t.role) || [];
          return (
            <div key={t.role} className="panel lift flex flex-col p-5">
              <div className="flex items-center gap-3">
                <Avatar name={t.codename} color={["#2563eb", "#db2777", "#ea580c", "#16a34a", "#0891b2", "#ca8a04", "#0d9488"][i % 7]} size={44} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-semibold">{t.role}</div>
                  <div className="text-[12px] text-muted">{t.codename} · {t.department}</div>
                </div>
                {onTeam.length > 0 && <span className="rounded-full bg-good-2 px-2 py-0.5 text-[11px] font-semibold text-good">On team</span>}
              </div>
              <div className="mt-3 text-[13px] font-medium text-ink-2">{t.tagline}</div>
              <details className="group/d mt-3 text-[12.5px] text-ink-2">
                <summary className="cursor-pointer list-none font-medium text-muted hover:text-ink">What it does <span className="inline-block transition group-open/d:rotate-180">⌄</span></summary>
                <ul className="mt-2 space-y-1">
                  {(STANDARDS[t.role]?.duties || t.responsibilities).map((r) => <li key={r} className="flex gap-1.5"><Check size={13} className="mt-0.5 shrink-0 text-good" /> {r}</li>)}
                </ul>
                {STANDARDS[t.role] && (
                  <div className="mt-2.5">
                    <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted">Real jobs it does</div>
                    <div className="flex flex-wrap gap-1">{STANDARDS[t.role].deliverables.map((d) => <span key={d.title} className="rounded-full bg-canvas px-2 py-0.5 text-[11.5px]">{d.title}</span>)}</div>
                  </div>
                )}
              </details>
              <div className="mt-auto flex gap-2 pt-4">
                <button className="btn btn-accent flex-1 justify-center" disabled={!!adding} onClick={() => addPreset(t.role)}>
                  {adding === t.role ? <Spinner /> : <UserPlus size={14} />} {onTeam.length ? "Add another" : "Add to team"}
                </button>
                <button className="btn btn-ghost" title="Build 3 custom versions of this role" onClick={() => { setRole(t.role); setDesc(t.summary); document.getElementById("custom-agent")?.scrollIntoView({ behavior: "smooth" }); }}>Customise</button>
              </div>
            </div>
          );
        })}
      </div>

      <div id="custom-agent" className="mb-3">
        <div className="kicker mb-1">Need something else?</div>
        <h2 className="font-display text-[22px] font-semibold">Build a custom agent</h2>
        <p className="text-[13px] text-muted">Type any role and compare three versions.</p>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className="space-y-4">
          <div className="panel p-5">
            <div className="mb-3 flex items-center gap-2 text-[14px] font-semibold"><UserPlus size={15} /> What role do you need?</div>
            <label className="label">Role</label>
            <input className="input" value={role} onChange={(e) => setRole(e.target.value)} placeholder="e.g. Social Media Manager" />
            <label className="label mt-3">What should they focus on? <span className="font-normal text-faint">(optional)</span></label>
            <textarea className="input min-h-[80px] text-[13px]" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="e.g. Grow our Instagram, run launch campaigns, write in our brand voice" />
            <button className="btn btn-primary mt-3 w-full justify-center" onClick={generate} disabled={loading || !role.trim()}>
              {loading ? <><Spinner /> Building agents…</> : <><Sparkles size={14} /> Build my agents</>}
            </button>
          </div>
        </div>

        <div>
          {!cands.length && !loading && (
            <div className="panel flex h-full min-h-[420px] flex-col items-center justify-center p-10 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-accent-2 text-accent-ink"><UserPlus size={20} /></div>
              <div className="mt-3 text-[16px] font-semibold">Compare three versions</div>
              <p className="mt-1 max-w-sm text-[13px] text-muted">Try each one, then add the best.</p>
            </div>
          )}
          {loading && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {[0, 1, 2].map((i) => <div key={i} className="panel h-[260px] animate-pulse bg-white" />)}
            </div>
          )}
          {cands.length > 0 && (
            <>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {cands.map((c) => (
                  <div key={c.id} className={`panel fade-in flex flex-col p-5 transition-all ${active?.id === c.id ? "border-ink ring-2 ring-ink/10" : ""}`}>
                    <div className="flex items-center gap-3">
                      <Avatar name={c.name} color={c.color} size={44} />
                      <div className="min-w-0">
                        <div className="truncate text-[15px] font-semibold">{c.name}</div>
                        <div className="text-[12px] font-medium text-accent-ink">{c.style}</div>
                      </div>
                    </div>
                    <p className="mt-3 text-[12.5px] leading-relaxed text-ink-2">{c.bio}</p>
                    <div className="mt-3 rounded-md bg-canvas p-2.5 text-[12px] italic text-muted">“{c.approach}”</div>
                    <div className="mt-3 flex flex-wrap gap-1">
                      {c.skills.map((s) => <span key={s} className="rounded bg-line-2 px-1.5 py-0.5 text-[11px] text-ink-2">{s}</span>)}
                    </div>
                    <div className="mt-auto flex gap-2 pt-4">
                      <button className="btn btn-ghost flex-1 justify-center" onClick={() => setActive(c)}><MessageSquare size={14} /> Test drive</button>
                      <button className="btn btn-primary flex-1 justify-center" onClick={() => hire(c)} disabled={hiring}><Check size={13} /> Add</button>
                    </div>
                  </div>
                ))}
              </div>
              {active && (
                <div className="panel fade-in mt-5 flex h-[400px] flex-col">
                  <div className="flex items-center gap-3 border-b border-line px-5 py-3">
                    <Avatar name={active.name} color={active.color} size={30} />
                    <div className="flex-1">
                      <div className="text-[13.5px] font-semibold">Test drive: {active.name}</div>
                      <div className="text-[12px] text-muted">{active.role} · {active.personality}</div>
                    </div>
                    <button className="btn btn-primary" onClick={() => hire(active)} disabled={hiring}>{hiring ? <Spinner /> : <Check size={14} />} Deploy {active.name}</button>
                  </div>
                  <div ref={scroller} className="flex-1 space-y-3 overflow-y-auto p-5">
                    {history.length === 0 && (
                      <div className="flex flex-wrap gap-2">
                        {QUESTIONS.map((q) => <button key={q} onClick={() => void ask(q)} className="rounded-full border border-line px-3 py-1 text-[12.5px] text-ink-2 hover:bg-line-2">{q}</button>)}
                      </div>
                    )}
                    {history.map((m, i) => (
                      <div key={i} className={`fade-in flex gap-2.5 ${m.role === "user" ? "justify-end" : ""}`}>
                        {m.role === "assistant" && <Avatar name={active.name} color={active.color} size={26} />}
                        <div className={`max-w-[75%] rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed ${m.role === "user" ? "bg-ink text-white" : "bg-canvas text-ink-2"}`}>{m.content}</div>
                      </div>
                    ))}
                    {thinking && <div className="flex items-center gap-2.5"><Avatar name={active.name} color={active.color} size={26} /><Typing /></div>}
                  </div>
                  <form onSubmit={(e) => { e.preventDefault(); void ask(input); }} className="flex gap-2 border-t border-line p-3">
                    <input className="input" value={input} onChange={(e) => setInput(e.target.value)} placeholder={`Ask ${active.name.split(" ")[0]} anything…`} disabled={thinking} />
                    <button className="btn btn-primary" disabled={!input.trim() || thinking}><ArrowRight size={14} /></button>
                  </form>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const EXT = [
  { key: "receptionist", title: "Receptionist & appointment booker", desc: "Answers questions and books real appointments into your calendar, by chat or voice call.", color: "#0891b2", items: ["Books, reschedules & cancels", "Voice calls in the browser", "Saves every customer as a contact"] },
  { key: "support", title: "Customer support agent", desc: "Resolves customer questions 24/7 from your company files and checks order status.", color: "#16a34a", items: ["Answers from your files & website", "Order lookup (Shopify, Woo, DB)", "Hands off to you when needed"] },
  { key: "verification", title: "Verification agent", desc: "Verifies a customer's identity before sharing booking or order details.", color: "#7c3aed", items: ["Checks email, phone or booking", "Never reveals data before verification", "Full audit trail"] },
  { key: "sales", title: "Sales & lead qualifier", desc: "Chats with website visitors, qualifies them, captures leads and books demos.", color: "#ea580c", items: ["Captures name, email & phone", "Pushes leads to your CRM", "Books demo calls"] },
];

function ExternalDeploy() {
  const { api, toast } = useApp();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  async function deploy(key: string) {
    setBusy(key);
    try {
      const r = await api<{ id: string }>("/api/customers", { body: { action: "deploy", template: key } });
      toast("Customer-facing agent is live. Share its link!");
      router.push(`/employees/${r.id}`);
    } catch (e) {
      toast((e as Error).message, "err");
      setBusy(null);
    }
  }
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {EXT.map((t) => (
        <div key={t.key} className="panel flex flex-col p-5">
          <div className="mb-3 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl text-white" style={{ background: t.color }}><Phone size={20} /></div>
            <div className="text-[15px] font-semibold">{t.title}</div>
          </div>
          <div className="text-[13px] text-ink-2">{t.desc}</div>
          <ul className="mt-3 space-y-1 text-[12.5px] text-muted">{t.items.map((i) => <li key={i} className="flex items-center gap-1.5"><Check size={13} className="text-good" /> {i}</li>)}</ul>
          <button className="btn btn-primary mt-4 w-fit" disabled={!!busy} onClick={() => deploy(t.key)}>{busy === t.key ? <Spinner /> : <ArrowRight size={14} />} Create & get link</button>
        </div>
      ))}
    </div>
  );
}

export default function HirePage() {
  const [type, setType] = useState<"internal" | "external">("internal");
  useEffect(() => { if (new URLSearchParams(window.location.search).get("type") === "external") setType("external"); }, []);
  return (
    <div>
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button onClick={() => setType("internal")} className={`panel flex items-start gap-3 p-4 text-left ${type === "internal" ? "ring-2 ring-accent" : ""}`}>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-2 text-accent-ink"><Building2 size={18} /></div>
          <div><div className="text-[14px] font-semibold">Internal team agent</div><div className="text-[12.5px] text-muted">Works inside your company.</div></div>
        </button>
        <button onClick={() => setType("external")} className={`panel flex items-start gap-3 p-4 text-left ${type === "external" ? "ring-2 ring-accent" : ""}`}>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-good-2 text-good"><Globe size={18} /></div>
          <div><div className="text-[14px] font-semibold">Customer-facing agent</div><div className="text-[12.5px] text-muted">Talks to your customers.</div></div>
        </button>
      </div>
      {type === "internal" ? <InternalHire /> : (
        <div className="fade-in">
          <PageHeader title="Add a customer agent" kicker="Talks to your customers" subtitle="Live in one click, with its own link." />
          <ExternalDeploy />
        </div>
      )}
    </div>
  );
}
