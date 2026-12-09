"use client";

import Link from "next/link";
import { useApp } from "@/components/StateProvider";
import { ActorAvatar, Badge, Empty, PageHeader, timeAgo, useNow, usd } from "@/components/ui";

export default function MissionsPage() {
  const { state } = useApp();
  const now = useNow();
  if (!state) return null;
  const { missions, employees } = state;
  return (
    <div className="fade-in">
      <PageHeader title="Tasks" subtitle="Everything your team is working on." />
      {missions.length === 0 ? (
        <Empty title="No tasks yet" text="Type a job in the box at the top." />
      ) : (
        <div data-tour="tasks-list" className="panel overflow-x-auto">
          <table className="w-full min-w-[640px] text-[13.5px]">
            <thead className="border-b border-line bg-canvas text-left text-[12px] text-muted">
              <tr>
                <th className="px-5 py-3 font-medium">Task</th>
                <th className="px-3 py-2.5 font-medium">Team</th>
                <th className="px-3 py-2.5 font-medium">Progress</th>
                <th className="px-3 py-2.5 font-medium">AI cost</th>
                <th className="px-3 py-2.5 font-medium">Started</th>
                <th className="px-5 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {missions.map((m) => {
                const done = m.tasks.filter((t) => t.status === "done").length;
                return (
                  <tr key={m.id} data-tour={m.status === "completed" ? "task-done" : m.status === "failed" ? undefined : "task-active"} className="hover:bg-canvas">
                    <td className="max-w-[420px] px-5 py-3">
                      <Link href={`/missions/${m.id}`} className="block truncate font-medium hover:text-accent-ink">{m.goal}</Link>
                      {m.summary && <div className="truncate text-[12px] text-faint">{m.summary}</div>}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex -space-x-2">
                        {Array.from(new Set(m.tasks.map((t) => t.assigneeId))).slice(0, 5).map((id) => <div key={id} className="rounded-full ring-2 ring-white"><ActorAvatar id={id} employees={employees} size={24} /></div>)}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-muted">{done}/{m.tasks.length || "–"}</td>
                    <td className="px-3 py-3 text-muted">{usd(m.cost)}</td>
                    <td className="px-3 py-3 text-muted">{timeAgo(m.createdAt, now)}</td>
                    <td className="px-5 py-3"><Badge s={m.status} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
