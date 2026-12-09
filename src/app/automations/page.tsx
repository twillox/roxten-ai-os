"use client";

import Link from "next/link";
import { useState } from "react";
import { Clock, Pause, Play, Plus, Repeat, Trash2, Zap } from "lucide-react";
import { useApp } from "@/components/StateProvider";
import { ConnectAI } from "@/components/ConnectAI";
import { Badge, Empty, PageHeader, Spinner, actorName, timeAgo, useNow } from "@/components/ui";
import type { Automation } from "@/lib/types";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const RECIPES: { name: string; command: string; every: Automation["every"]; time: string; weekday: number }[] = [
  { name: "Monday sales report", command: "Write a weekly sales and marketing report with wins, problems and 3 priorities for this week", every: "week", time: "09:00", weekday: 1 },
  { name: "Daily social posts", command: "Write today's 2 social media posts (Instagram caption + story idea) for our audience", every: "day", time: "08:30", weekday: 1 },
  { name: "Friday competitor watch", command: "Research what our competitors and the market did this week and suggest 2 responses", every: "week", time: "16:00", weekday: 5 },
];

function describe(a: Pick<Automation, "every" | "time" | "weekday">) {
  if (a.every === "hour") return "Every hour";
  if (a.every === "day") return `Every day at ${a.time}`;
  return `Every ${DAYS[a.weekday]} at ${a.time}`;
}

function until(at: number, now: number) {
  const s = Math.max(0, Math.round((at - now) / 1000));
  if (s < 60) return "in under a minute";
  const m = Math.round(s / 60);
  if (m < 60) return `in ${m} min`;
  const h = Math.round(m / 60);
  if (h < 48) return `in ${h} h`;
  return `in ${Math.round(h / 24)} days`;
}

export default function AutomationsPage() {
  const { state, api, toast } = useApp();
  const now = useNow(20000);
  const [form, setForm] = useState({ name: "", command: "", every: "week" as Automation["every"], time: "09:00", weekday: 1, assigneeId: "" });
  const [busy, setBusy] = useState<string | null>(null);
  if (!state) return null;
  const autos = state.automations || [];

  async function act(body: Record<string, unknown>, label: string, msg: string) {
    setBusy(label);
    try {
      await api("/api/automations", { body });
      toast(msg, "ok");
      return true;
    } catch (e) {
      toast((e as Error).message, "err");
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function create() {
    if (await act({ action: "create", ...form, assigneeId: form.assigneeId || null }, "create", "Automation created")) setForm({ ...form, name: "", command: "" });
  }

  return (
    <div className="fade-in">
      <PageHeader title="Autopilot" kicker="Recurring jobs" subtitle="Set a job once. It repeats on its own." />
      <div className="mb-5"><ConnectAI /></div>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[400px_minmax(0,1fr)]">
        <section className="panel h-fit p-5">
          <div className="mb-3 flex items-center gap-2 text-[14px] font-semibold"><Plus size={15} className="text-accent-ink" /> New automation</div>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {RECIPES.map((r) => <button key={r.name} className="chip" onClick={() => setForm({ ...form, ...r })}><Zap size={11} /> {r.name}</button>)}
          </div>
          <label className="block text-[12px] font-semibold text-muted">What should the team do each time?
            <textarea className="input mt-1 min-h-[90px]" value={form.command} onChange={(e) => setForm({ ...form, command: e.target.value })} placeholder="e.g. Write a weekly report of sales, marketing and customer feedback" />
          </label>
          <label className="mt-3 block text-[12px] font-semibold text-muted">Name (optional)
            <input className="input mt-1" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Weekly report" />
          </label>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <label className="text-[12px] font-semibold text-muted">How often
              <select className="input mt-1" value={form.every} onChange={(e) => setForm({ ...form, every: e.target.value as Automation["every"] })}>
                <option value="hour">Every hour</option><option value="day">Every day</option><option value="week">Every week</option>
              </select>
            </label>
            {form.every !== "hour" && (
              <label className="text-[12px] font-semibold text-muted">At
                <input className="input mt-1" type="time" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} />
              </label>
            )}
            {form.every === "week" && (
              <label className="col-span-2 text-[12px] font-semibold text-muted">On
                <select className="input mt-1" value={form.weekday} onChange={(e) => setForm({ ...form, weekday: Number(e.target.value) })}>
                  {DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
                </select>
              </label>
            )}
          </div>
          <label className="mt-3 block text-[12px] font-semibold text-muted">Who does it
            <select className="input mt-1" value={form.assigneeId} onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}>
              <option value="">JARVIS plans it with the whole team</option>
              {state.employees.map((e) => <option key={e.id} value={e.id}>{e.name} · {e.role}</option>)}
            </select>
          </label>
          <button className="btn btn-primary mt-4 w-full justify-center" disabled={!!busy || form.command.trim().length < 5} onClick={create}>{busy === "create" ? <Spinner /> : <Repeat size={14} />} Create automation</button>
        </section>

        <div className="min-w-0 space-y-4">
          {autos.length === 0 ? (
            <Empty title="No automations yet" text="Pick a recipe or write your own." />
          ) : autos.map((a) => {
            const last = a.runs[0] && state.missions.find((m) => m.id === a.runs[0].missionId);
            return (
              <div key={a.id} className={`panel p-5 ${a.enabled ? "" : "opacity-70"}`}>
                <div className="flex flex-wrap items-start gap-3">
                  <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${a.enabled ? "bg-accent-2 text-accent-ink" : "bg-line-2 text-muted"}`}><Repeat size={18} /></div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[14px] font-semibold">{a.name}</div>
                    <div className="mt-0.5 text-[12.5px] text-ink-2">{a.command}</div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted">
                      <span className="flex items-center gap-1"><Clock size={12} /> {describe(a)}</span>
                      <span>{a.enabled ? `Next run ${until(a.nextRunAt, now)}` : "Paused"}</span>
                      <span>{a.assigneeId ? `By ${actorName(a.assigneeId, state.employees)}` : "Whole team"}</span>
                      <span>{a.runs.length} run{a.runs.length === 1 ? "" : "s"}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button className="btn btn-primary" disabled={!!busy} onClick={() => act({ action: "run", id: a.id }, `run-${a.id}`, "Running now — see Tasks")}>{busy === `run-${a.id}` ? <Spinner /> : <Play size={13} />} Run now</button>
                    <button className="btn btn-ghost" disabled={!!busy} onClick={() => act({ action: "update", id: a.id, patch: { enabled: !a.enabled } }, `tog-${a.id}`, a.enabled ? "Paused" : "Resumed")}>{a.enabled ? <Pause size={13} /> : <Play size={13} />} {a.enabled ? "Pause" : "Resume"}</button>
                    <button className="btn btn-ghost" title="Delete" disabled={!!busy} onClick={() => confirm(`Delete "${a.name}"?`) && act({ action: "delete", id: a.id }, `del-${a.id}`, "Deleted")}><Trash2 size={13} /></button>
                  </div>
                </div>
                {last && (
                  <Link href={`/missions/${last.id}`} className="mt-3 flex items-center gap-2 rounded-lg bg-canvas px-3 py-2 text-[12.5px] hover:bg-line-2">
                    <span className="text-muted">Last run {timeAgo(a.runs[0].at, now)}:</span>
                    <span className="min-w-0 flex-1 truncate font-medium">{last.goal}</span>
                    <Badge s={last.status} />
                  </Link>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
