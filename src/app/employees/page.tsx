"use client";

import Link from "next/link";
import { useState } from "react";
import { UserPlus } from "lucide-react";
import { useApp } from "@/components/StateProvider";
import { Avatar, Badge, PageHeader, rating, usd } from "@/components/ui";

export default function EmployeesPage() {
  const { state } = useApp();
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("All");
  if (!state) return null;
  const depts = ["All", ...Array.from(new Set(state.employees.map((e) => e.department)))];
  const list = state.employees.filter((e) => (dept === "All" || e.department === dept) && (e.name + e.role + e.skills.join(" ")).toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="fade-in">
      <PageHeader
        title="Your agents" kicker="Your AI team"
        subtitle={`${state.employees.length} agents working for you, 24/7.`}
        actions={<Link href="/hire" className="btn btn-primary"><UserPlus size={15} /> Add an agent</Link>}
      />
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <input className="input sm:max-w-[280px]" placeholder="Search agents…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="flex flex-wrap gap-1.5">
          {depts.map((d) => <button key={d} onClick={() => setDept(d)} className={`chip ${dept === d ? "chip-active" : ""}`}>{d}</button>)}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {list.map((e) => {
          const r = rating(e);
          const mgr = state.employees.find((x) => x.id === e.managerId);
          return (
            <Link key={e.id} href={`/employees/${e.id}`} className="panel fade-in p-5 transition hover:-translate-y-0.5 hover:shadow-md">
              <div className="flex items-start gap-3">
                <Avatar name={e.name} color={e.color} size={44} status={e.status} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-semibold">{e.name}</div>
                  <div className="truncate text-[12.5px] text-muted">{e.role}</div>
                  {e.kind === "external"
                    ? <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-good-2 px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-good">Customer-facing · 24/7</span>
                    : <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-accent-2 px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-accent-ink">Internal · 24/7</span>}
                </div>
                <Badge s={e.status} />
              </div>
              <div className="mt-3 h-9 text-[12.5px] leading-snug text-ink-2">{e.currentTask ? <span className="text-accent-ink">Working on: {e.currentTask}</span> : <span className="line-clamp-2">{e.tagline || e.personality}</span>}</div>
              <div className="mt-3 grid grid-cols-3 gap-2 border-t border-line pt-3 text-center">
                <div><div className="text-[15px] font-semibold">{e.stats.tasksCompleted}</div><div className="text-[11.5px] text-faint">tasks done</div></div>
                <div><div className="text-[15px] font-semibold">{r ? `★ ${r.toFixed(1)}` : "–"}</div><div className="text-[11.5px] text-faint">quality</div></div>
                <div><div className="text-[15px] font-semibold">{usd(e.stats.cost)}</div><div className="text-[11.5px] text-faint">AI cost</div></div>
              </div>
              <div className="mt-3 text-[11.5px] text-faint">{e.department} · reports to {mgr ? mgr.name : "you"}</div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
