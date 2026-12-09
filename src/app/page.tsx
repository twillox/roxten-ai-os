"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, ArrowUpRight, Check, Globe, ListChecks, Mail, Megaphone, MessagesSquare, Repeat, UserPlus } from "lucide-react";
import { useApp } from "@/components/StateProvider";
import { ConnectAI } from "@/components/ConnectAI";
import { ActorAvatar, Avatar, Badge, JarvisMark, Spinner, timeAgo, useNow } from "@/components/ui";

const EXAMPLES = ["Write this week's sales report", "Plan a festive season offer", "Reply ideas for unhappy reviews", "Who is working right now?"];

export default function HomePage() {
  const { state, api, toast } = useApp();
  const router = useRouter();
  const now = useNow(15000);
  const [cmd, setCmd] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  if (!state?.company) return null;
  const { employees, missions, approvals, company } = state;

  const working = employees.filter((e) => e.status === "working");
  const pending = approvals.filter((a) => a.status === "pending");
  const external = employees.filter((e) => e.kind === "external");
  const dayAgo = Date.now() - 86400_000;
  const chatsToday = state.conversations.filter((c) => c.updatedAt > dayAgo).length;
  const upcoming = state.appointments.filter((a) => a.status === "booked" && a.start > Date.now()).length;
  const needReply = state.inbox.filter((e) => e.analysis?.needsReply && e.status === "new").length;
  const emailOn = state.integrations.some((i) => i.id === "email");
  const hour = new Date().getHours();
  const first = (company.founderName || "there").split(" ")[0];

  const steps = [
    { done: state.provider.own, title: "Make your AI fast", text: "", href: "/settings", cta: "Speed up" },
    { done: external.length > 0, title: "Add a customer agent", text: "", href: "/hire?type=external", cta: "Add agent" },
    { done: emailOn, title: "Connect your email", text: "", href: "/integrations", cta: "Connect" },
    { done: state.docs.some((d) => d.tags.includes("website")) || state.docs.length > 2, title: "Add your website or price list", text: "", href: "/integrations", cta: "Teach" },
    { done: missions.length > 0, title: "Give your team a job", text: "", href: "#ask", cta: "Try it" },
  ];
  const doneCount = steps.filter((s) => s.done).length;

  async function run(t: string) {
    if (!t.trim() || busy) return;
    setBusy(true);
    setAnswer(null);
    try {
      const r = await api<{ type: string; missionId?: string; employeeIds?: string[]; text: string }>("/api/command", { body: { text: t } });
      setCmd("");
      if (r.type === "mission" && r.missionId) router.push(`/missions/${r.missionId}`);
      else if (r.type === "hire") { toast(r.text); if (r.employeeIds?.length === 1) router.push(`/employees/${r.employeeIds[0]}`); }
      else setAnswer(r.text);
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  }

  const goals = [
    { href: external.length ? "/customers" : "/hire?type=external", icon: MessagesSquare, title: "Talk to my customers", text: "An agent answers questions, books appointments and takes calls, day and night.", stat: external.length ? `${chatsToday} chat${chatsToday === 1 ? "" : "s"} today · ${upcoming} upcoming booking${upcoming === 1 ? "" : "s"}` : "Not set up yet", tone: "#f0541a" },
    { href: "/email", icon: Mail, title: "Handle my email", text: "Your inbox gets sorted by importance and replies are written for you.", stat: emailOn ? `${needReply} email${needReply === 1 ? "" : "s"} need a reply` : "Not connected yet", tone: "#2563a8" },
    { href: "/marketing", icon: Megaphone, title: "Get more customers", text: "Social posts, email offers, ads and a check-up of your website.", stat: `${state.campaigns.length} piece${state.campaigns.length === 1 ? "" : "s"} created`, tone: "#157a4e" },
    { href: "/missions", icon: ListChecks, title: "Get a job done", text: "Reports, plans, research, budgets. Your team works on it together.", stat: `${missions.filter((m) => m.status === "completed").length} jobs finished`, tone: "#191712" },
    { href: "/studio", icon: Globe, title: "Make a website", text: "Describe it in one sentence and an agent designs and builds it.", stat: `${state.sites.length} site${state.sites.length === 1 ? "" : "s"} built`, tone: "#8a5a00" },
    { href: "/automations", icon: Repeat, title: "Run things on autopilot", text: "Weekly reports, daily posts, anything on a schedule.", stat: `${state.automations.filter((a) => a.enabled).length} running`, tone: "#6b4fa8" },
  ];

  return (
    <div className="space-y-8">
      <section id="ask" data-tour="home-ask" className="panel-ink fade-in relative overflow-hidden p-6 sm:p-9">
        <div className="pointer-events-none absolute -right-24 -top-28 h-80 w-80 rounded-full bg-accent opacity-25 blur-3xl" />
        <div className="pointer-events-none absolute inset-0 opacity-[0.07]" style={{ backgroundImage: "radial-gradient(#fff 1px, transparent 1px)", backgroundSize: "18px 18px" }} />
        <div className="relative grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-end">
          <div>
            <div className="kicker !text-[#8f897c]">Good {hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"}, {first}</div>
            <h1 className="mt-3 text-[34px] font-bold leading-[1.02] text-white sm:text-[48px]">What should your<br className="hidden sm:block" /> <span className="text-accent">AI team</span> do today?</h1>
            <p className="mt-3 max-w-xl text-[15px] text-[#b9b3a6]">Type it like a message. Your team does the rest.</p>
            <form onSubmit={(e) => { e.preventDefault(); void run(cmd); }} className="mt-6 flex items-center gap-2 rounded-full bg-[#fffdf9] p-1.5 pl-2 shadow-2xl">
              <JarvisMark size={38} active={busy} />
              <input className="h-11 min-w-0 flex-1 bg-transparent px-1 text-[15.5px] text-ink outline-none placeholder:text-faint" value={cmd} onChange={(e) => setCmd(e.target.value)} placeholder="e.g. Write a welcome email for new customers" disabled={busy} />
              <button className="btn btn-accent h-11 shrink-0 px-5 text-[14.5px]" disabled={busy || !cmd.trim()}>{busy ? <Spinner /> : <ArrowRight size={17} />} <span className="hidden sm:inline">{busy ? "Working" : "Go"}</span></button>
            </form>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {EXAMPLES.map((x) => <button key={x} disabled={busy} onClick={() => void run(x)} className="rounded-full border border-white/15 px-3 py-1.5 text-[12.5px] text-[#d8d2c4] transition hover:border-white/40 hover:text-white">{x}</button>)}
            </div>
            {answer && <div className="fade-in mt-4 flex gap-3 rounded-2xl bg-white/[0.07] p-4 text-[14.5px] leading-relaxed text-[#f3efe6]"><JarvisMark size={26} /> <div>{answer}</div></div>}
          </div>
          <Link href="/employees" className="group hidden rounded-3xl border border-white/10 bg-white/[0.04] p-5 transition hover:bg-white/[0.07] lg:block">
            <div className="kicker !text-[#8f897c]">Your team right now</div>
            <div className="mt-4 flex -space-x-2.5">
              {employees.slice(0, 6).map((e) => <div key={e.id} className="rounded-[12px] ring-[3px] ring-night"><Avatar name={e.name} color={e.color} size={40} status={e.status === "working" ? "working" : undefined} /></div>)}
            </div>
            <div className="mt-4 font-display text-[40px] font-bold leading-none text-white">{employees.length}</div>
            <div className="mt-1 text-[13px] text-[#b9b3a6]">AI agents · <span className="text-accent">{working.length} working</span> · {employees.length - working.length} ready</div>
            <div className="mt-4 flex items-center gap-1 text-[12.5px] font-semibold text-white">See your team <ArrowUpRight size={14} className="transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5" /></div>
          </Link>
        </div>
      </section>

      {pending.length > 0 && (
        <Link href="/approvals" className="fade-in flex items-center gap-4 rounded-[20px] bg-accent p-4 text-white transition hover:bg-accent-ink sm:p-5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white font-display text-[20px] font-bold text-accent">{pending.length}</div>
          <div className="min-w-0 flex-1">
            <div className="font-display text-[17px] font-bold">{pending.length === 1 ? "1 thing is waiting for your OK" : `${pending.length} things are waiting for your OK`}</div>
            <div className="truncate text-[13.5px] text-white/85">{pending[0].action.subject}{pending.length > 1 ? ` and ${pending.length - 1} more` : ""}</div>
          </div>
          <span className="hidden items-center gap-1 rounded-full bg-white/15 px-4 py-2 text-[13.5px] font-semibold sm:flex">Review <ArrowRight size={15} /></span>
        </Link>
      )}

      {doneCount < steps.length && (
        <section className="panel fade-in overflow-hidden">
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4 sm:px-6">
            <div>
              <div className="kicker">Start here</div>
              <h2 className="mt-1 text-[21px] font-bold">Set up in {steps.length} steps</h2>
            </div>
            <div className="ml-auto flex items-center gap-3">
              <div className="h-2 w-36 overflow-hidden rounded-full bg-line-2"><div className="h-full rounded-full bg-accent transition-all duration-700" style={{ width: `${(doneCount / steps.length) * 100}%` }} /></div>
              <span className="font-mono text-[12px] text-muted">{doneCount}/{steps.length}</span>
            </div>
          </div>
          <div className="divide-y divide-line">
            {steps.map((s, i) => (
              <div key={s.title} className={`flex items-center gap-4 px-5 py-3 sm:px-6 ${s.done ? "opacity-55" : ""}`}>
                <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-display text-[14px] font-bold ${s.done ? "bg-good text-white" : "border-2 border-ink text-ink"}`}>{s.done ? <Check size={16} strokeWidth={3} /> : i + 1}</div>
                <div className="min-w-0 flex-1">
                  <div className={`text-[14.5px] font-semibold ${s.done ? "line-through decoration-faint" : ""}`}>{s.title}</div>
                </div>
                {!s.done && (s.href.startsWith("#")
                  ? <button className="btn btn-ghost h-9" onClick={() => document.querySelector<HTMLInputElement>("#ask input")?.focus()}>{s.cta}</button>
                  : <Link href={s.href} className="btn btn-ghost h-9">{s.cta} <ArrowRight size={14} /></Link>)}
              </div>
            ))}
          </div>
          {!state.provider.own && <div className="border-t border-line bg-line-2/50 p-4 sm:px-6"><ConnectAI /></div>}
        </section>
      )}

      <section>
        <div className="mb-4">
          <h2 className="text-[22px] font-bold">What do you need?</h2>
        </div>
        <div className="stagger grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {goals.map((g) => (
            <Link key={g.title} href={g.href} className="panel lift group flex flex-col p-5">
              <div className="flex items-start justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl text-white" style={{ background: g.tone }}><g.icon size={20} /></div>
                <ArrowUpRight size={18} className="text-faint transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-ink" />
              </div>
              <div className="mt-3 font-display text-[18px] font-bold leading-tight">{g.title}</div>
              <div className="mt-2 font-mono text-[11.5px] text-muted">{g.stat}</div>
            </Link>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section data-tour="home-jobs" className="panel">
          <div className="flex items-center justify-between px-5 pb-2 pt-5 sm:px-6">
            <h2 className="text-[19px] font-bold">Latest jobs</h2>
            <Link href="/missions" className="text-[13px] font-semibold text-ink underline decoration-accent decoration-2 underline-offset-4">See all</Link>
          </div>
          {missions.length === 0 ? (
            <div className="px-6 pb-8 pt-4 text-[14px] text-muted">No jobs yet. Type one in the box above.</div>
          ) : (
            <div className="px-2 pb-2">
              {missions.slice(0, 6).map((m) => {
                const done = m.tasks.filter((t) => t.status === "done").length;
                const pct = m.status === "completed" ? 100 : m.tasks.length ? Math.round((done / m.tasks.length) * 100) : 5;
                const team = Array.from(new Set(m.tasks.map((t) => t.assigneeId)));
                return (
                  <Link key={m.id} href={`/missions/${m.id}`} className="flex items-center gap-4 rounded-2xl px-3 py-3 hover:bg-line-2/60 sm:px-4">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14.5px] font-medium">{m.goal}</div>
                      <div className="mt-2 flex items-center gap-3">
                        <div className="h-1.5 max-w-[180px] flex-1 overflow-hidden rounded-full bg-line-2">
                          <div className={`h-full rounded-full transition-all duration-500 ${m.status === "failed" ? "bg-bad" : m.status === "completed" ? "bg-good" : "bg-accent"}`} style={{ width: `${pct}%` }} />
                        </div>
                        <span className="font-mono text-[11.5px] text-faint">{timeAgo(m.createdAt, now)}</span>
                      </div>
                    </div>
                    <div className="hidden -space-x-2 sm:flex">{team.slice(0, 4).map((id) => <div key={id} className="rounded-[10px] ring-2 ring-panel"><ActorAvatar id={id} employees={employees} size={28} /></div>)}</div>
                    <Badge s={m.status} />
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        <section data-tour="home-agents" className="panel">
          <div className="flex items-center justify-between px-5 pb-2 pt-5">
            <h2 className="text-[19px] font-bold">Your agents</h2>
            <span className="font-mono text-[11.5px] text-muted">{working.length} working</span>
          </div>
          <div className="px-2 pb-2">
            {employees.slice(0, 7).map((e) => (
              <Link key={e.id} href={`/employees/${e.id}`} className="flex items-center gap-3 rounded-2xl px-3 py-2.5 hover:bg-line-2/60">
                <Avatar name={e.name} color={e.color} size={36} status={e.status} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 truncate text-[14px] font-semibold">{e.name}{e.kind === "external" && <span className="rounded-full bg-accent-2 px-1.5 text-[10px] font-semibold text-accent-ink">talks to customers</span>}</div>
                  <div className="truncate text-[12.5px] text-muted">{e.currentTask ? <span className="text-accent-ink">Now: {e.currentTask}</span> : e.role}</div>
                </div>
              </Link>
            ))}
            <Link href="/hire" className="mt-1 flex items-center justify-center gap-2 rounded-2xl border border-dashed border-line py-2.5 text-[13.5px] font-semibold text-muted hover:border-ink hover:text-ink"><UserPlus size={15} /> Add an agent</Link>
          </div>
        </section>
      </div>
    </div>
  );
}
