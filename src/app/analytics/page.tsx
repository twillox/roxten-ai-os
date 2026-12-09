"use client";

import Link from "next/link";
import { useApp } from "@/components/StateProvider";
import { Avatar, PageHeader, fmtTokens, rating, usd } from "@/components/ui";

export default function AnalyticsPage() {
  const { state } = useApp();
  if (!state) return null;
  const { employees, missions } = state;
  const tasks = missions.flatMap((m) => m.tasks);
  const done = tasks.filter((t) => t.status === "done");
  const failed = tasks.filter((t) => t.status === "failed");
  const revised = done.filter((t) => t.attempts > 1).length;
  const avgScore = done.filter((t) => t.reviewScore !== null).reduce((s, t, _, a) => s + (t.reviewScore || 0) / a.length, 0);
  const durations = done.filter((t) => t.startedAt && t.finishedAt).map((t) => (t.finishedAt! - t.startedAt!) / 1000);
  const avgDur = durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : 0;
  const cost = missions.reduce((s, m) => s + m.cost, 0);
  const tokens = missions.reduce((s, m) => s + m.tokens, 0);
  const depts = Array.from(new Set(employees.map((e) => e.department)));
  const maxTasks = Math.max(1, ...employees.map((e) => e.stats.tasksCompleted));
  const humanCost = done.length * 1500; // assumption: ₹1,500 of human time per comparable task

  return (
    <div className="fade-in">
      <PageHeader title="Insights" subtitle="Work done, quality and cost." />
      <div className="mb-6 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        {[
          ["Tasks delivered", done.length],
          ["Right first time", done.length ? `${Math.round(((done.length - revised) / done.length) * 100)}%` : "–"],
          ["Avg quality", avgScore ? `★ ${avgScore.toFixed(2)}` : "–"],
          ["Avg task time", avgDur ? `${avgDur.toFixed(1)}s` : "–"],
          ["AI usage", fmtTokens(tokens)],
          ["AI spend", usd(cost)],
        ].map(([k, v]) => (
          <div key={k as string} className="panel p-4">
            <div className="text-[12px] text-muted">{k}</div>
            <div className="mt-1 text-[22px] font-semibold tracking-tight">{v}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-5">
        <div className="panel">
          <div className="border-b border-line px-5 py-3.5 text-[15px] font-semibold">Top performers</div>
          <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-[13.5px]">
            <thead className="border-b border-line bg-canvas text-left text-[12px] text-muted">
              <tr>
                <th className="px-5 py-2.5 font-medium">Employee</th>
                <th className="px-3 py-2.5 font-medium">Tasks</th>
                <th className="px-3 py-2.5 font-medium">Rating</th>
                <th className="px-3 py-2.5 font-medium">Improved</th>
                <th className="px-3 py-2.5 font-medium">Failed</th>
                <th className="px-5 py-2.5 font-medium">Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {[...employees].sort((a, b) => b.stats.tasksCompleted - a.stats.tasksCompleted).map((e) => {
                const r = rating(e);
                return (
                  <tr key={e.id} className="hover:bg-canvas">
                    <td className="px-5 py-2.5">
                      <Link href={`/employees/${e.id}`} className="flex items-center gap-2.5">
                        <Avatar name={e.name} color={e.color} size={26} />
                        <div><div className="font-medium">{e.name}</div><div className="text-[11.5px] text-muted">{e.role}</div></div>
                      </Link>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-line-2"><div className="h-full rounded-full bg-accent" style={{ width: `${(e.stats.tasksCompleted / maxTasks) * 100}%` }} /></div>
                        {e.stats.tasksCompleted}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">{r ? `★ ${r.toFixed(1)}` : "–"}</td>
                    <td className="px-3 py-2.5">{e.stats.revisions}</td>
                    <td className="px-3 py-2.5">{e.stats.tasksFailed}</td>
                    <td className="px-5 py-2.5">{usd(e.stats.cost)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        </div>

        <div className="space-y-5">
          <div className="panel p-5">
            <div className="mb-3 text-[14px] font-semibold">Department workload</div>
            {depts.map((d) => {
              const n = tasks.filter((t) => employees.find((e) => e.id === t.assigneeId)?.department === d).length;
              const pct = tasks.length ? (n / tasks.length) * 100 : 0;
              return (
                <div key={d} className="mb-2.5">
                  <div className="mb-1 flex justify-between text-[12.5px]"><span className="text-ink-2">{d}</span><span className="text-muted">{n} tasks</span></div>
                  <div className="h-2 overflow-hidden rounded-full bg-line-2"><div className="h-full rounded-full bg-ink transition-all" style={{ width: `${pct}%` }} /></div>
                </div>
              );
            })}
          </div>
          <div className="panel p-5">
            <div className="mb-1 text-[14px] font-semibold">AI vs. human cost</div>
            <div className="text-[12px] text-muted">Estimate. Assumes ₹1,500 of human time for each comparable task.</div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-lg bg-canvas p-3"><div className="text-[11.5px] text-muted">Human team</div><div className="text-[18px] font-semibold">₹{humanCost.toLocaleString("en-IN")}</div></div>
              <div className="rounded-lg bg-good-2 p-3"><div className="text-[11.5px] text-good">AI workforce</div><div className="text-[18px] font-semibold text-good">{usd(cost)}</div></div>
            </div>
            <div className="mt-3 text-[12px] text-muted">{failed.length} failed task{failed.length === 1 ? "" : "s"} · {revised} improved after a quality check.</div>
          </div>
        </div>
      </div>
    </div>
  );
}
