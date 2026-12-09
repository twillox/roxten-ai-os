"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useApp } from "@/components/StateProvider";
import { Avatar, Badge, PageHeader } from "@/components/ui";
import { DEPARTMENTS } from "@/lib/roles";
import type { Employee } from "@/lib/types";

export default function OrgPage() {
  const { state, api, toast } = useApp();
  const [sel, setSel] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  if (!state?.company) return null;
  const emps = state.employees;
  const roots = emps.filter((e) => !e.managerId || !emps.some((x) => x.id === e.managerId));
  const selected = emps.find((e) => e.id === sel) || null;

  const toggle = (id: string) => setCollapsed((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id); else n.add(id);
    return n;
  });

  async function update(id: string, patch: Partial<Employee>) {
    try {
      await api(`/api/employees/${id}`, { method: "PATCH", body: patch });
      toast("Organization updated");
    } catch (e) {
      toast((e as Error).message, "err");
    }
  }

  const Node = ({ e, depth }: { e: Employee; depth: number }) => {
    const kids = emps.filter((x) => x.managerId === e.id);
    const isCol = collapsed.has(e.id);
    return (
      <div className="flex flex-col items-center">
        <div className="relative">
          <button onClick={() => setSel(e.id)} className={`flex w-[200px] items-center gap-2.5 rounded-lg border bg-white px-3 py-2.5 text-left shadow-sm transition-all hover:shadow-md ${sel === e.id ? "border-ink ring-2 ring-ink/10" : "border-line"}`}>
            <Avatar name={e.name} color={e.color} size={32} status={e.status} />
            <div className="min-w-0">
              <div className="truncate text-[13px] font-semibold">{e.name}</div>
              <div className="truncate text-[11.5px] text-muted">{e.role}</div>
            </div>
          </button>
          {kids.length > 0 && (
            <button onClick={() => toggle(e.id)} className="absolute -bottom-2.5 left-1/2 z-10 flex h-5 -translate-x-1/2 items-center gap-0.5 rounded-full border border-line bg-white px-1.5 text-[10.5px] text-muted hover:text-ink">
              {isCol ? <ChevronRight size={11} /> : <ChevronDown size={11} />}{kids.length}
            </button>
          )}
        </div>
        {kids.length > 0 && !isCol && (
          <>
            <div className="h-6 w-px bg-line" />
            <div className="flex gap-4">
              {kids.map((k, i) => (
                <div key={k.id} className="relative flex flex-col items-center">
                  {kids.length > 1 && <div className={`absolute top-0 h-px bg-line ${i === 0 ? "left-1/2 right-0" : i === kids.length - 1 ? "left-0 right-1/2" : "left-0 right-0"}`} style={{ marginLeft: i === 0 ? 0 : -8, marginRight: i === kids.length - 1 ? 0 : -8 }} />}
                  <div className="h-5 w-px bg-line" />
                  <Node e={k} depth={depth + 1} />
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    );
  };

  return (
    <div className="fade-in">
      <PageHeader title="Org chart" subtitle="Who reports to whom." />
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-5">
        <div className="panel overflow-auto p-8">
          <div className="flex min-w-max flex-col items-center">
            <div className="flex w-[200px] items-center gap-2.5 rounded-lg border border-accent bg-accent-2 px-3 py-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-white">You</div>
              <div><div className="text-[13px] font-semibold">{state.company.founderName}</div><div className="text-[11.5px] text-accent-ink">Founder</div></div>
            </div>
            <div className="h-6 w-px bg-line" />
            <div className="flex w-[200px] items-center gap-2.5 rounded-lg border border-ink bg-ink px-3 py-2.5 text-white">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-[13px] font-bold">J</div>
              <div><div className="text-[13px] font-semibold">JARVIS</div><div className="text-[11.5px] text-white/60">Team lead · hands out the work</div></div>
            </div>
            <div className="h-6 w-px bg-line" />
            <div className="flex gap-6">
              {roots.map((r, i) => (
                <div key={r.id} className="relative flex flex-col items-center">
                  {roots.length > 1 && <div className={`absolute top-0 h-px bg-line ${i === 0 ? "left-1/2 right-0" : i === roots.length - 1 ? "left-0 right-1/2" : "left-0 right-0"}`} style={{ marginLeft: i === 0 ? 0 : -12, marginRight: i === roots.length - 1 ? 0 : -12 }} />}
                  <div className="h-5 w-px bg-line" />
                  <Node e={r} depth={0} />
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="panel h-fit p-5">
          {!selected ? (
            <div className="text-[13px] text-muted">
              <div className="mb-2 text-[14px] font-semibold text-ink">Departments</div>
              {Array.from(new Set(emps.map((e) => e.department))).map((d) => (
                <div key={d} className="flex items-center justify-between border-b border-line py-2 last:border-0">
                  <span className="text-ink-2">{d}</span>
                  <span>{emps.filter((e) => e.department === d).length} · {emps.filter((e) => e.department === d && e.status === "working").length} working</span>
                </div>
              ))}
              <p className="mt-4 text-[12px]">Select an employee to change their manager or department.</p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <Avatar name={selected.name} color={selected.color} size={40} status={selected.status} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-semibold">{selected.name}</div>
                  <div className="truncate text-[12px] text-muted">{selected.role}</div>
                </div>
                <Badge s={selected.status} />
              </div>
              <div>
                <label className="label">Reports to</label>
                <select className="input" value={selected.managerId || ""} onChange={(e) => update(selected.id, { managerId: e.target.value || null })}>
                  <option value="">Founder (you)</option>
                  {emps.filter((x) => x.id !== selected.id).map((x) => <option key={x.id} value={x.id}>{x.name} — {x.role}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Department</label>
                <select className="input" value={selected.department} onChange={(e) => update(selected.id, { department: e.target.value })}>
                  {Array.from(new Set([...DEPARTMENTS, selected.department])).map((d) => <option key={d}>{d}</option>)}
                </select>
              </div>
              <Link href={`/employees/${selected.id}`} className="btn btn-ghost w-full justify-center">Open profile</Link>
              <button className="w-full text-center text-[12px] text-muted hover:text-ink" onClick={() => setSel(null)}>Close</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
