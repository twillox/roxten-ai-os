"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Pause, Play, ThumbsDown, ThumbsUp, Trash2, Send, X, Copy, ExternalLink, Globe, Lock, Code2, Check } from "lucide-react";
import { useApp } from "@/components/StateProvider";
import { Avatar, Badge, Spinner, Typing, fmtTokens, rating, timeAgo, useNow, usd, ModelChip } from "@/components/ui";
import { DEPARTMENTS, TOOL_LABELS, charterFor } from "@/lib/roles";
import { standardFor } from "@/lib/standards";
import type { Mission, MissionTask } from "@/lib/types";
import type { Employee } from "@/lib/types";

type Msg = { role: "user" | "assistant"; content: string; sources?: string[] };
const chatStore = new Map<string, Msg[]>(); // keeps chats while navigating

export default function EmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { state, api, toast } = useApp();
  const router = useRouter();
  const now = useNow();
  const [tab, setTab] = useState<"job" | "overview" | "config" | "memory">("job");
  const emp = state?.employees.find((e) => e.id === id);

  if (!state) return null;
  if (!emp) return <div className="panel p-10 text-center text-muted">Employee not found. <Link href="/employees" className="text-accent-ink">Back</Link></div>;

  const r = rating(emp);
  const mgr = state.employees.find((e) => e.id === emp.managerId);
  const reports = state.employees.filter((e) => e.managerId === emp.id);
  const tasks = state.missions.flatMap((m) => m.tasks.filter((t) => t.assigneeId === emp.id).map((t) => ({ ...t, mission: m })));

  async function fire() {
    if (!emp || !confirm(`Retire AI agent ${emp.name}? Agents reporting to it move to its manager. This cannot be undone.`)) return;
    try {
      await api(`/api/employees/${emp.id}`, { method: "DELETE" });
      toast(`${emp.name} was retired`, "info");
      router.push("/employees");
    } catch (e) {
      toast((e as Error).message, "err");
    }
  }

  async function togglePause() {
    if (!emp) return;
    try {
      await api(`/api/employees/${emp.id}`, { method: "PATCH", body: { status: emp.status === "paused" ? "idle" : "paused" } });
      toast(emp.status === "paused" ? `${emp.name} is running again` : `${emp.name} is paused and won't get new tasks`, "info");
    } catch (e) {
      toast((e as Error).message, "err");
    }
  }

  return (
    <div className="fade-in">
      <Link href="/employees" className="mb-3 inline-flex items-center gap-1 text-[12.5px] text-muted hover:text-ink"><ArrowLeft size={13} /> AI Employees</Link>
      <div className="panel mb-5 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:gap-5">
        <Avatar name={emp.name} color={emp.color} size={64} status={emp.status} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[24px] font-bold tracking-tight">{emp.name}</h1>
            <Badge s={emp.status} />
            <span className="rounded-md bg-accent-2 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-accent-ink">AI agent</span>
            <ModelChip model={tasks.find((t) => t.model)?.model} />
          </div>
          <div className="text-[13.5px] text-muted">{emp.role} · {emp.department} · reports to {mgr ? <Link className="text-accent-ink" href={`/employees/${mgr.id}`}>{mgr.name}</Link> : "you"}</div>
          <div className="mt-1 text-[13px] text-ink-2">{emp.currentTask ? <span className="text-accent-ink">Working on: {emp.currentTask}</span> : emp.tagline}</div>
        </div>
        <div className="flex gap-2">
          <button className="btn btn-ghost" onClick={togglePause}>{emp.status === "paused" ? <><Play size={14} /> Activate</> : <><Pause size={14} /> Pause</>}</button>
          <button className="btn btn-danger" onClick={fire}><Trash2 size={14} /> Retire agent</button>
        </div>
      </div>

      <AccessPanel emp={emp} />

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_420px] gap-5">
        <div>
          <div className="mb-4 flex gap-1 border-b border-line">
            {(["job", "overview", "config", "memory"] as const).map((t) => (
              <button key={t} onClick={() => setTab(t)} className={`border-b-2 px-3 pb-2 text-[13px] font-medium capitalize ${tab === t ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink"}`}>
                {t === "job" ? "Job & standard" : t === "config" ? "Settings" : t === "overview" ? "Stats & history" : `What they remember (${emp.memory.length})`}
              </button>
            ))}
          </div>

          {tab === "job" && <JobStandard emp={emp} tasks={tasks} />}

          {tab === "overview" && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {[
                  ["Tasks completed", emp.stats.tasksCompleted],
                  ["Quality score", r ? `★ ${r.toFixed(1)}/5` : "–"],
                  ["Improved after feedback", emp.stats.revisions],
                  ["Failed", emp.stats.tasksFailed],
                  ["AI usage", fmtTokens(emp.stats.tokens)],
                  ["AI cost", usd(emp.stats.cost)],
                  ["Founder 👍 / 👎", `${emp.stats.thumbsUp} / ${emp.stats.thumbsDown}`],
                  ["Added", timeAgo(emp.hiredAt, now)],
                ].map(([k, v]) => (
                  <div key={k as string} className="panel p-3.5">
                    <div className="text-[11.5px] text-muted">{k}</div>
                    <div className="mt-0.5 text-[18px] font-semibold">{v}</div>
                  </div>
                ))}
              </div>
              <FeedbackBox emp={emp} />
              <div className="panel">
                <div className="border-b border-line px-5 py-3 text-[14px] font-semibold">Work history</div>
                {tasks.length === 0 ? (
                  <div className="px-5 py-8 text-center text-[13px] text-muted">No assignments yet. Chat with {emp.name.split(" ")[0]} and click “Assign as task”, or mention them in a command: “{emp.name.split(" ")[0]}, write …”</div>
                ) : (
                  <div className="divide-y divide-line">
                    {tasks.slice(0, 15).map((t) => (
                      <Link key={t.id} href={`/missions/${t.mission.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-canvas">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13px] font-medium">{t.title}</div>
                          <div className="truncate text-[12px] text-faint">{t.mission.goal}</div>
                        </div>
                        {t.reviewScore !== null && <span className="text-[12px] text-muted">★ {t.reviewScore.toFixed(1)}</span>}
                        <Badge s={t.status} />
                      </Link>
                    ))}
                  </div>
                )}
              </div>
              {reports.length > 0 && (
                <div className="panel p-5">
                  <div className="mb-3 text-[14px] font-semibold">Direct reports</div>
                  <div className="flex flex-wrap gap-3">
                    {reports.map((x) => <Link key={x.id} href={`/employees/${x.id}`} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 hover:bg-canvas"><Avatar name={x.name} color={x.color} size={24} /><span className="text-[13px]">{x.name}</span></Link>)}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === "config" && <ConfigForm key={emp.id} emp={emp} employees={state.employees} />}

          {tab === "memory" && (
            <div className="panel divide-y divide-line">
              {emp.memory.length === 0 && <div className="p-8 text-center text-[13px] text-muted">No memories yet.</div>}
              {emp.memory.map((m) => (
                <div key={m.id} className="group flex items-start gap-3 px-5 py-3">
                  <span className={`mt-0.5 rounded px-1.5 py-0.5 text-[10.5px] font-semibold uppercase ${m.kind === "task" ? "bg-accent-2 text-accent-ink" : m.kind === "feedback" ? "bg-warn-2 text-warn" : m.kind === "knowledge" ? "bg-good-2 text-good" : "bg-line-2 text-muted"}`}>{m.kind}</span>
                  <div className="flex-1 text-[13px] text-ink-2">{m.text}<div className="text-[11px] text-faint">{timeAgo(m.at, now)}</div></div>
                  <button title="Forget this" className="text-faint opacity-0 hover:text-bad group-hover:opacity-100" onClick={() => api(`/api/employees/${emp.id}`, { body: { action: "forget", memoryId: m.id } }).catch((e) => toast((e as Error).message, "err"))}><X size={14} /></button>
                </div>
              ))}
            </div>
          )}
        </div>

        <ChatPanel emp={emp} />
      </div>
    </div>
  );
}

function FeedbackBox({ emp }: { emp: Employee }) {
  const { api, toast } = useApp();
  const [text, setText] = useState("");
  const send = async (positive: boolean) => {
    try {
      await api(`/api/employees/${emp.id}`, { body: { action: "feedback", positive, text } });
      setText("");
      toast(positive ? `Praise sent to ${emp.name.split(" ")[0]}` : `${emp.name.split(" ")[0]} will apply your feedback on future work`);
    } catch (e) {
      toast((e as Error).message, "err");
    }
  };
  return (
    <div className="panel flex items-center gap-2 p-3">
      <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder={`Performance feedback for ${emp.name.split(" ")[0]} (saved to memory and instructions)…`} />
      <button className="btn btn-ghost" onClick={() => send(true)}><ThumbsUp size={14} /></button>
      <button className="btn btn-ghost" onClick={() => send(false)} disabled={!text.trim()} title="Needs improvement — write what to change"><ThumbsDown size={14} /></button>
    </div>
  );
}

function ConfigForm({ emp, employees }: { emp: Employee; employees: Employee[] }) {
  const { api, toast } = useApp();
  const [f, setF] = useState({ name: emp.name, role: emp.role, department: emp.department, personality: emp.personality, instructions: emp.instructions, managerId: emp.managerId || "", tools: emp.tools, skills: emp.skills.join(", ") });
  const [saving, setSaving] = useState(false);
  async function save() {
    setSaving(true);
    try {
      await api(`/api/employees/${emp.id}`, { method: "PATCH", body: { ...f, managerId: f.managerId || null, skills: f.skills.split(",").map((s) => s.trim()).filter(Boolean) } });
      toast("Saved");
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="panel space-y-4 p-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div><label className="label">Name</label><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        <div><label className="label">Designation</label><input className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} /></div>
        <div>
          <label className="label">Department</label>
          <select className="input" value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })}>
            {Array.from(new Set([...DEPARTMENTS, f.department])).map((d) => <option key={d}>{d}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Reports to</label>
          <select className="input" value={f.managerId} onChange={(e) => setF({ ...f, managerId: e.target.value })}>
            <option value="">Founder (you)</option>
            {employees.filter((x) => x.id !== emp.id).map((x) => <option key={x.id} value={x.id}>{x.name} — {x.role}</option>)}
          </select>
        </div>
      </div>
      <div><label className="label">Personality</label><input className="input" value={f.personality} onChange={(e) => setF({ ...f, personality: e.target.value })} /></div>
      <div><label className="label">Skills <span className="font-normal text-faint">(comma separated)</span></label><input className="input" value={f.skills} onChange={(e) => setF({ ...f, skills: e.target.value })} /></div>
      <div><label className="label">How they should work <span className="font-normal text-faint">(instructions)</span></label><textarea className="input min-h-[110px] text-[13px]" value={f.instructions} onChange={(e) => setF({ ...f, instructions: e.target.value })} /></div>
      <div>
        <label className="label">What they&apos;re allowed to do</label>
        <div className="space-y-2">
          {Object.entries(TOOL_LABELS).map(([k, t]) => (
            <label key={k} className="flex cursor-pointer items-center gap-3 rounded-lg border border-line px-3 py-2.5 hover:bg-canvas">
              <input type="checkbox" checked={f.tools.includes(k)} onChange={(e) => setF({ ...f, tools: e.target.checked ? [...f.tools, k] : f.tools.filter((x) => x !== k) })} />
              <div className="flex-1"><div className="text-[13px] font-medium">{t.label}</div><div className="text-[12px] text-muted">{t.desc}</div></div>
              {t.approval && <span className="rounded bg-warn-2 px-1.5 py-0.5 text-[11px] text-warn">Approval required</span>}
            </label>
          ))}
        </div>
      </div>
      <div className="flex justify-end"><button className="btn btn-primary" onClick={save} disabled={saving}>{saving && <Spinner />} Save changes</button></div>
    </div>
  );
}

function ChatPanel({ emp }: { emp: Employee }) {
  const { api, toast } = useApp();
  const router = useRouter();
  const [msgs, setMsgs] = useState<Msg[]>(() => chatStore.get(emp.id) || []);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const first = emp.name.split(" ")[0];

  useEffect(() => {
    chatStore.set(emp.id, msgs);
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [msgs, emp.id, busy]);

  async function send(override?: string) {
    const t = (override ?? input).trim();
    if (!t || busy) return;
    const h: Msg[] = [...msgs, { role: "user", content: t }];
    setMsgs(h);
    setInput("");
    setBusy(true);
    try {
      const r = await api<{ reply: string; sources: string[] }>(`/api/employees/${emp.id}`, { body: { action: "chat", history: msgs.map(({ role, content }) => ({ role, content })), message: t } });
      setMsgs([...h, { role: "assistant", content: r.reply, sources: r.sources }]);
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  }

  async function assign(task: string) {
    try {
      const r = await api<{ missionId: string }>(`/api/employees/${emp.id}`, { body: { action: "assign", task } });
      toast(`Assigned to ${first}`, "info");
      router.push(`/missions/${r.missionId}`);
    } catch (e) {
      toast((e as Error).message, "err");
    }
  }

  const lastUser = [...msgs].reverse().find((m) => m.role === "user");

  return (
    <div className="panel flex h-[520px] flex-col lg:sticky lg:top-4 lg:h-[calc(100dvh-110px)]">
      <div className="flex items-center gap-2.5 border-b border-line px-4 py-3">
        <Avatar name={emp.name} color={emp.color} size={28} status={emp.status} />
        <div className="flex-1">
          <div className="text-[13.5px] font-semibold">Talk to {first}</div>
          <div className="text-[11.5px] text-muted">Knows your company files and past work</div>
        </div>
      </div>
      <div ref={scroller} className="flex-1 space-y-3 overflow-y-auto p-4">
        {msgs.length === 0 && (
          <div className="space-y-2 pt-2">
            {["Introduce yourself", "What are you working on?", "What do you know about our products?"].map((q) => (
              <button key={q} onClick={() => void send(q)} className="block w-full rounded-lg border border-line px-3 py-2 text-left text-[12.5px] text-ink-2 hover:bg-line-2">{q}</button>
            ))}
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`fade-in flex gap-2 ${m.role === "user" ? "justify-end" : ""}`}>
            {m.role === "assistant" && <Avatar name={emp.name} color={emp.color} size={24} />}
            <div className={`max-w-[82%] rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed ${m.role === "user" ? "bg-ink text-white" : "bg-canvas text-ink-2"}`}>
              {m.content}
              {m.sources && m.sources.length > 0 && <div className="mt-1.5 text-[11px] text-accent-ink">Sources: {m.sources.join(", ")}</div>}
            </div>
          </div>
        ))}
        {busy && <div className="flex items-center gap-2"><Avatar name={emp.name} color={emp.color} size={24} /><Typing /></div>}
      </div>
      {lastUser && !busy && (
        <div className="border-t border-line px-3 pt-2">
          <button onClick={() => assign(lastUser.content)} className="flex w-full items-center gap-2 rounded-md bg-accent-2 px-3 py-2 text-left text-[12.5px] text-accent-ink hover:brightness-95">
            <Send size={13} /> <span className="truncate">Assign as task: “{lastUser.content}”</span>
          </button>
        </div>
      )}
      <form onSubmit={(e) => { e.preventDefault(); void send(); }} className="flex gap-2 p-3">
        <input className="input" value={input} onChange={(e) => setInput(e.target.value)} placeholder={`Message ${first}…`} disabled={busy} />
        <button className="btn btn-primary" disabled={!input.trim() || busy}><ArrowRight size={14} /></button>
      </form>
    </div>
  );
}

const ABILITY_TEXT: Record<string, string> = {
  support: "Answer questions",
  book_appointments: "Book appointments",
  verify_identity: "Verify customers",
  capture_leads: "Capture leads",
  order_lookup: "Look up orders",
};

function AccessPanel({ emp }: { emp: Employee }) {
  const { api, toast } = useApp();
  const [origin, setOrigin] = useState("");
  const [greeting, setGreeting] = useState(emp.external?.greeting || "");
  const [services, setServices] = useState((emp.external?.services || []).join(", "));
  const [busy, setBusy] = useState(false);
  useEffect(() => setOrigin(window.location.origin), []);
  useEffect(() => { setGreeting(emp.external?.greeting || ""); setServices((emp.external?.services || []).join(", ")); }, [emp.external?.greeting, emp.external?.services]);

  async function act(body: Record<string, unknown>, msg: string) {
    setBusy(true);
    try { await api("/api/customers", { body }); toast(msg); } catch (e) { toast((e as Error).message, "err"); } finally { setBusy(false); }
  }

  if (emp.kind !== "external" || !emp.external) {
    return (
      <div className="panel mb-5 flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <Lock size={18} className="shrink-0 text-muted" />
        <div className="flex-1 text-[13px]"><b>Internal agent.</b> <span className="text-muted">Customers can&apos;t reach it.</span></div>
        <button className="btn btn-ghost" disabled={busy} onClick={() => act({ action: "make-external", agentId: emp.id }, `${emp.name} is now customer-facing`)}><Globe size={14} /> Make customer-facing</button>
      </div>
    );
  }
  const x = emp.external;
  const link = `${origin}/a/${x.slug}`;
  const embed = `<script src="${origin}/embed.js" data-agent="${x.slug}" data-color="${emp.color}"></script>`;
  const patch = (p: Record<string, unknown>, msg: string) => act({ action: "update-external", agentId: emp.id, patch: p }, msg);

  return (
    <div className="panel mb-5 p-5">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Globe size={16} className="text-good" />
        <div className="text-[14px] font-semibold">Customer-facing agent</div>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${x.enabled ? "bg-good-2 text-good" : "bg-line-2 text-muted"}`}>{x.enabled ? "● Live" : "Offline"}</span>
        <div className="flex-1" />
        <button className="btn btn-ghost h-8" disabled={busy} onClick={() => patch({ enabled: !x.enabled }, x.enabled ? "Taken offline" : "Back online")}>{x.enabled ? "Go offline" : "Go live"}</button>
        <button className="btn btn-ghost h-8" disabled={busy} onClick={() => confirm("Make this agent internal-only? Its public link will stop working.") && act({ action: "make-internal", agentId: emp.id }, "Now internal-only")}><Lock size={13} /> Make internal</button>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <div>
            <div className="mb-1 text-[12px] font-semibold text-muted">Public link: share it anywhere (WhatsApp, Instagram bio, QR code, email)</div>
            <div className="flex gap-2">
              <input className="input font-mono text-[12px]" readOnly value={link} />
              <button className="btn btn-ghost" onClick={() => { void navigator.clipboard.writeText(link); toast("Link copied"); }}><Copy size={13} /></button>
              <a className="btn btn-primary" href={link} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Try</a>
            </div>
          </div>
          <div>
            <div className="mb-1 flex items-center gap-1 text-[12px] font-semibold text-muted"><Code2 size={12} /> Website widget: paste before &lt;/body&gt; on your site</div>
            <div className="flex gap-2">
              <input className="input font-mono text-[11px]" readOnly value={embed} />
              <button className="btn btn-ghost" onClick={() => { void navigator.clipboard.writeText(embed); toast("Embed code copied"); }}><Copy size={13} /></button>
            </div>
          </div>
          <div className="text-[12px] text-muted">Telegram: connect a bot in <Link href="/integrations" className="text-accent-ink hover:underline">Connected apps</Link> with link name <code className="rounded bg-line-2 px-1">{x.slug}</code>. Conversations show up in <Link href="/customers" className="text-accent-ink hover:underline">Customers</Link>.</div>
        </div>
        <div className="space-y-3">
          <div>
            <div className="mb-1 text-[12px] font-semibold text-muted">What it can do</div>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(ABILITY_TEXT).map(([k, label]) => {
                const on = x.abilities.includes(k as never);
                return <button key={k} disabled={busy} className={`chip ${on ? "chip-active" : ""}`} onClick={() => patch({ abilities: on ? x.abilities.filter((a) => a !== k) : [...x.abilities, k] }, "Saved")}>{label}</button>;
              })}
              <button disabled={busy} className={`chip ${x.voice ? "chip-active" : ""}`} onClick={() => patch({ voice: !x.voice }, x.voice ? "Voice calls off" : "Voice calls on")}>Voice calls</button>
            </div>
          </div>
          <label className="block text-[12px] font-semibold text-muted">Greeting
            <div className="mt-1 flex gap-2"><input className="input" value={greeting} onChange={(e) => setGreeting(e.target.value)} /><button className="btn btn-ghost" disabled={busy} onClick={() => patch({ greeting }, "Greeting saved")}>Save</button></div>
          </label>
          {x.abilities.includes("book_appointments") && (
            <label className="block text-[12px] font-semibold text-muted">Bookable services (comma separated) · <Link href="/customers?tab=bookings" className="font-normal text-accent-ink">opening hours</Link>
              <div className="mt-1 flex gap-2"><input className="input" value={services} onChange={(e) => setServices(e.target.value)} placeholder="Haircut (30 min), Consultation" /><button className="btn btn-ghost" disabled={busy} onClick={() => patch({ services: services.split(",") }, "Services saved")}>Save</button></div>
            </label>
          )}
        </div>
      </div>
      <PlaybookEditor emp={emp} />
    </div>
  );
}

function PlaybookEditor({ emp }: { emp: Employee }) {
  const { api, toast } = useApp();
  const pb = emp.external?.playbook;
  const [open, setOpen] = useState(false);
  const [workflow, setWorkflow] = useState("");
  const [rules, setRules] = useState("");
  const [faqs, setFaqs] = useState("");
  const [escalate, setEscalate] = useState("");
  const [collect, setCollect] = useState<string[]>([]);
  const [confirmEmail, setConfirmEmail] = useState(false);
  const [reminder, setReminder] = useState(0);
  const [followUp, setFollowUp] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!pb) return;
    setWorkflow(pb.workflow.join("\n"));
    setRules(pb.rules.join("\n"));
    setFaqs(pb.faqs.map((f) => `Q: ${f.q}\nA: ${f.a}`).join("\n\n"));
    setEscalate(pb.escalateOn.join(", "));
    setCollect(pb.collect);
    setConfirmEmail(pb.confirmEmail);
    setReminder(pb.reminderHours);
    setFollowUp(pb.followUp);
  }, [pb]);

  async function save(reset = false) {
    setBusy(true);
    try {
      const parsedFaqs = faqs.split(/\n\s*\n/).map((b) => ({ q: b.match(/Q:\s*([\s\S]*?)(\nA:|$)/)?.[1]?.trim() || "", a: b.match(/A:\s*([\s\S]*)/)?.[1]?.trim() || "" })).filter((f) => f.q && f.a);
      const patch = reset ? { resetPlaybook: true } : { playbook: { workflow: workflow.split("\n"), rules: rules.split("\n"), faqs: parsedFaqs, collect, confirmEmail, reminderHours: reminder, followUp, escalateOn: escalate.split(",") } };
      await api("/api/customers", { body: { action: "update-external", agentId: emp.id, patch } });
      toast(reset ? "Playbook reset to the preset" : "Playbook saved. The agent follows it from the next message");
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  }

  if (!pb) return null;
  return (
    <div className="mt-4 rounded-xl border border-line">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 px-4 py-3 text-left">
        <span className="text-[13.5px] font-semibold">Playbook</span>
        <span className="text-[12px] text-muted">· {pb.workflow.length} steps, {pb.rules.length} rules{pb.confirmEmail ? ", confirmations" : ""}{pb.reminderHours ? `, reminders ${pb.reminderHours}h before` : ""}{pb.followUp ? ", follow-ups" : ""}. Preset and ready. Edit anything.</span>
        <span className="ml-auto text-[12px] text-accent-ink">{open ? "Hide" : "View & edit"}</span>
      </button>
      {open && (
        <div className="grid grid-cols-1 gap-4 border-t border-line p-4 lg:grid-cols-2">
          <label className="block text-[12px] font-semibold text-muted">Workflow: the steps it always follows (one per line)
            <textarea className="input mt-1 min-h-[220px] text-[12.5px]" value={workflow} onChange={(e) => setWorkflow(e.target.value)} />
          </label>
          <div className="space-y-3">
            <label className="block text-[12px] font-semibold text-muted">Hard rules (one per line)
              <textarea className="input mt-1 min-h-[110px] text-[12.5px]" value={rules} onChange={(e) => setRules(e.target.value)} />
            </label>
            <label className="block text-[12px] font-semibold text-muted">Approved answers (Q: … / A: …, blank line between)
              <textarea className="input mt-1 min-h-[90px] text-[12.5px]" value={faqs} onChange={(e) => setFaqs(e.target.value)} placeholder={"Q: Do you have parking?\nA: Yes, free parking behind the shop."} />
            </label>
          </div>
          <div className="space-y-2">
            <div className="text-[12px] font-semibold text-muted">Must collect before completing</div>
            <div className="flex gap-1.5">{["name", "phone", "email"].map((k) => <button key={k} className={`chip ${collect.includes(k) ? "chip-active" : ""}`} onClick={() => setCollect((c) => c.includes(k) ? c.filter((x) => x !== k) : [...c, k])}>{k}</button>)}</div>
            <label className="block text-[12px] font-semibold text-muted">Always hand off to you when the topic is
              <input className="input mt-1" value={escalate} onChange={(e) => setEscalate(e.target.value)} />
            </label>
          </div>
          <div className="space-y-2 text-[12.5px]">
            <div className="text-[12px] font-semibold text-muted">Follow-through (sent automatically from your connected email)</div>
            <label className="flex items-center gap-2"><input type="checkbox" checked={confirmEmail} onChange={(e) => setConfirmEmail(e.target.checked)} /> Send booking confirmations</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={reminder > 0} onChange={(e) => setReminder(e.target.checked ? 24 : 0)} /> Send reminders <input type="number" className="input h-8 w-20" value={reminder} min={0} max={168} onChange={(e) => setReminder(Number(e.target.value))} /> hours before</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={followUp} onChange={(e) => setFollowUp(e.target.checked)} /> Send thank-you / review request after the visit</label>
          </div>
          <div className="flex gap-2 lg:col-span-2">
            <button className="btn btn-primary" disabled={busy} onClick={() => save()}>{busy ? <Spinner /> : null} Save playbook</button>
            <button className="btn btn-ghost" disabled={busy} onClick={() => confirm("Reset to the preset playbook?") && save(true)}>Reset to preset</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** The ROXTEN employee standard for this agent: job description, quality bar, real jobs to run, and proof of finished work. */
function JobStandard({ emp, tasks }: { emp: Employee; tasks: (MissionTask & { mission: Mission })[] }) {
  const { api, toast } = useApp();
  const router = useRouter();
  const [running, setRunning] = useState<string | null>(null);
  const std = standardFor(emp.role, emp.department);
  const charter = charterFor(emp.role, emp.department);
  const first = emp.name.split(" ")[0];
  const done = tasks.filter((t) => t.status === "done");
  const scored = done.filter((t) => t.reviewScore !== null);
  const avg = scored.length ? scored.reduce((a, t) => a + (t.reviewScore || 0), 0) / scored.length : null;

  async function run(title: string, brief: string) {
    setRunning(title);
    try {
      const r = await api<{ missionId: string }>(`/api/employees/${emp.id}`, { body: { action: "assign", task: brief } });
      toast(`${first} started: ${title}`, "info");
      router.push(`/missions/${r.missionId}`);
    } catch (e) {
      toast((e as Error).message, "err");
      setRunning(null);
    }
  }

  if (!std || !charter) {
    return <div className="panel p-8 text-center text-[13.5px] text-muted">This is a custom role. Its job is set in <b>Settings</b> → instructions.</div>;
  }

  return (
    <div className="space-y-5">
      <div className="panel overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line bg-night px-5 py-3.5 text-white">
          <span className="rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider">ROXTEN standard</span>
          <span className="text-[15px] font-semibold">{std.role}</span>
          <span className="ml-auto text-[12.5px] text-[#b9b3a6]">{emp.department}</span>
        </div>
        <div className="grid gap-0 md:grid-cols-2">
          <div className="border-b border-line p-5 md:border-b-0 md:border-r">
            <div className="mb-3 text-[12px] font-semibold uppercase tracking-wider text-muted">Job description</div>
            <ol className="space-y-2">
              {std.duties.map((d, i) => (
                <li key={d} className="flex gap-2.5 text-[13.5px] leading-snug">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent-2 text-[11px] font-bold text-accent-ink">{i + 1}</span>{d}
                </li>
              ))}
            </ol>
          </div>
          <div className="p-5">
            <div className="mb-3 text-[12px] font-semibold uppercase tracking-wider text-muted">Quality bar · checked on every task</div>
            <ul className="space-y-2">
              {charter.doneWhen.map((d) => (
                <li key={d} className="flex gap-2.5 text-[13.5px] leading-snug"><Check size={16} className="mt-0.5 shrink-0 text-good" />{d}</li>
              ))}
            </ul>
            <p className="mt-4 rounded-xl bg-canvas px-3 py-2.5 text-[12.5px] text-muted">A reviewer scores each piece of work against this list. Work that misses it is sent back and redone.</p>
          </div>
        </div>
      </div>

      <div className="panel p-5">
        <div className="mb-1 text-[15px] font-semibold">Give {first} real work</div>
        <div className="mb-4 text-[13px] text-muted">One click starts the job. You get the finished result, reviewed.</div>
        <div className="grid gap-3 sm:grid-cols-2">
          {std.deliverables.map((d) => (
            <div key={d.title} className="flex flex-col rounded-2xl border border-line p-4">
              <div className="text-[14px] font-semibold">{d.title}</div>
              <div className="mt-1 line-clamp-2 flex-1 text-[12.5px] text-muted" title={d.brief}>{d.brief}</div>
              <button className="btn btn-primary mt-3 self-start" disabled={!!running || emp.status === "paused"} onClick={() => run(d.title, d.brief)}>
                {running === d.title ? <><Spinner /> Starting…</> : <><Play size={13} /> Run now</>}
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="panel">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line px-5 py-3.5">
          <div className="text-[15px] font-semibold">Proof of work</div>
          <div className="text-[13px] text-muted"><b className="text-ink">{done.length}</b> finished</div>
          <div className="text-[13px] text-muted"><b className="text-ink">{avg ? `★ ${avg.toFixed(1)}/5` : "–"}</b> average review</div>
        </div>
        {done.length === 0 ? (
          <div className="px-5 py-8 text-center text-[13px] text-muted">No finished work yet. Click <b>Run now</b> on a job above.</div>
        ) : (
          <div className="divide-y divide-line">
            {done.slice(0, 6).map((t) => (
              <Link key={t.id} href={`/missions/${t.mission.id}`} className="block px-5 py-3.5 hover:bg-canvas">
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{t.title}</div>
                  {t.reviewScore !== null && <span className="shrink-0 rounded-full bg-good-2 px-2 py-0.5 text-[11.5px] font-semibold text-good">★ {t.reviewScore.toFixed(1)}</span>}
                  <ArrowRight size={14} className="shrink-0 text-faint" />
                </div>
                <div className="mt-1 line-clamp-2 text-[12.5px] text-muted">{t.output.replace(/[#*_`>|-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 220)}</div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
