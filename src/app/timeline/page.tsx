"use client";

import Link from "next/link";
import { useState } from "react";
import { useApp } from "@/components/StateProvider";
import { ActorAvatar, Empty, PageHeader, actorName } from "@/components/ui";

const TYPES = ["all", "company", "hire", "mission", "task", "review", "approval", "email", "knowledge", "config", "error"];

export default function TimelinePage() {
  const { state } = useApp();
  const [type, setType] = useState("all");
  const [actor, setActor] = useState("all");
  if (!state) return null;
  const events = state.events.filter((e) => (type === "all" || e.type === type) && (actor === "all" || e.actorId === actor));
  const groups = new Map<string, typeof events>();
  for (const e of events) {
    const k = new Date(e.at).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
    groups.set(k, [...(groups.get(k) || []), e]);
  }
  return (
    <div className="fade-in">
      <PageHeader title="Activity log" subtitle="Everything that happened, newest first." />
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <select className="input sm:max-w-[200px]" value={type} onChange={(e) => setType(e.target.value)}>
          {TYPES.map((t) => <option key={t} value={t}>{t === "all" ? "All event types" : t}</option>)}
        </select>
        <select className="input sm:max-w-[240px]" value={actor} onChange={(e) => setActor(e.target.value)}>
          <option value="all">Everyone</option>
          <option value="founder">You</option>
          <option value="jarvis">JARVIS</option>
          <option value="reviewer">Quality check</option>
          {state.employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
        <span className="text-[12px] text-faint">{events.length} events</span>
      </div>
      {events.length === 0 ? <Empty title="No events" text="Nothing matches these filters yet." /> : (
        <div className="space-y-6">
          {Array.from(groups.entries()).map(([day, list]) => (
            <div key={day}>
              <div className="kicker mb-2">{day}</div>
              <div className="panel divide-y divide-line">
                {list.map((e) => (
                  <div key={e.id} className="flex items-center gap-3 px-5 py-3">
                    <span className="w-14 text-[11.5px] tabular-nums text-faint">{new Date(e.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                    <ActorAvatar id={e.actorId} employees={state.employees} size={24} />
                    <div className="min-w-0 flex-1 text-[13px] text-ink-2">
                      <span className="font-medium text-ink">{actorName(e.actorId, state.employees)}</span> · {e.text}
                    </div>
                    <span className={`hidden rounded px-1.5 sm:inline py-0.5 text-[10.5px] font-semibold uppercase ${e.type === "error" ? "bg-bad-2 text-bad" : e.type === "approval" || e.type === "email" ? "bg-warn-2 text-warn" : "bg-line-2 text-muted"}`}>{e.type}</span>
                    {e.missionId && <Link href={`/missions/${e.missionId}`} className="text-[12px] text-accent-ink hover:underline">View</Link>}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
