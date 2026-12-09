"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, Mail, X } from "lucide-react";
import { useApp } from "@/components/StateProvider";
import { ActorAvatar, Badge, Empty, PageHeader, Spinner, actorName, timeAgo, useNow } from "@/components/ui";
import type { Approval } from "@/lib/types";

export default function ApprovalsPage() {
  const { state } = useApp();
  const now = useNow();
  const [filter, setFilter] = useState<"pending" | "history">("pending");
  if (!state) return null;
  const pending = state.approvals.filter((a) => a.status === "pending");
  const history = state.approvals.filter((a) => a.status !== "pending");
  const list = filter === "pending" ? pending : history;
  return (
    <div className="fade-in">
      <PageHeader title="Needs your OK" kicker="Approvals" subtitle="Nothing leaves your company until you approve it." />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        {(["pending", "history"] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`chip ${filter === f ? "chip-active" : ""}`}>
            {f === "pending" ? `Waiting for you (${pending.length})` : `Done (${history.length})`}
          </button>
        ))}
        <span className="text-[12.5px] text-faint sm:ml-auto">{state.provider.email === "smtp" ? "Approved emails are sent from your connected account" : <>Approved emails open in your mail app · <Link href="/settings" className="text-accent-ink hover:underline">connect email</Link> to send automatically</>}</span>
      </div>
      {list.length === 0 ? (
        <Empty title={filter === "pending" ? "You're all caught up 🎉" : "Nothing here yet"} text={filter === "pending" ? "When an employee wants to send an email or take another external action, it shows up here first." : "Approved and rejected requests will be listed here with their results."} />
      ) : (
        <div className="space-y-4">
          {list.map((a) => <ApprovalCard key={a.id} a={a} now={now} />)}
        </div>
      )}
    </div>
  );
}

function ApprovalCard({ a, now }: { a: Approval; now: number }) {
  const { state, api, toast } = useApp();
  const [to, setTo] = useState(a.action.to);
  const [subject, setSubject] = useState(a.action.subject);
  const [body, setBody] = useState(a.action.body);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<null | "approve" | "reject">(null);
  if (!state) return null;
  const emp = state.employees.find((e) => e.id === a.employeeId);
  const mission = state.missions.find((m) => m.id === a.missionId);
  const pending = a.status === "pending";

  async function decide(decision: "approve" | "reject") {
    if (decision === "approve" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to.trim())) {
      toast("Enter a valid recipient email first", "err");
      return;
    }
    setBusy(decision);
    try {
      const r = await api<Approval>(`/api/approvals/${a.id}`, { body: { decision, edits: { to, subject, body }, note } });
      toast(decision === "reject" ? "Rejected — nothing was sent" : r.result, r.status === "failed" ? "err" : "ok");
      if (decision === "approve" && r.mailto) window.location.href = r.mailto;
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="panel fade-in overflow-hidden">
      <div className="flex items-center gap-3 border-b border-line px-5 py-3.5">
        <ActorAvatar id={a.employeeId} employees={state.employees} size={32} />
        <div className="min-w-0 flex-1">
          <div className="text-[13.5px] font-semibold">{actorName(a.employeeId, state.employees)} wants to send an email</div>
          <div className="truncate text-[12px] text-muted">
            {emp?.role} · {timeAgo(a.createdAt, now)}
            {mission && <> · task <Link href={`/missions/${mission.id}`} className="text-accent-ink hover:underline">{mission.goal}</Link></>}
          </div>
        </div>
        <Badge s={a.status} />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_260px]">
        <div className="space-y-3 p-5">
          <div className="flex items-center gap-2">
            <span className="w-16 shrink-0 text-[12.5px] font-semibold text-muted">To</span>
            <input className="input" value={to} onChange={(e) => setTo(e.target.value)} disabled={!pending} />
          </div>
          <div className="flex items-center gap-2">
            <span className="w-16 shrink-0 text-[12.5px] font-semibold text-muted">Subject</span>
            <input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} disabled={!pending} />
          </div>
          <textarea className="input min-h-[170px] text-[13px]" value={body} onChange={(e) => setBody(e.target.value)} disabled={!pending} />
          {a.mailto && <a href={a.mailto} className="btn btn-ghost w-fit"><Mail size={14} /> Open in mail app again</a>}
          {a.result && <div className={`rounded-lg px-3 py-2 text-[12.5px] ${a.status === "failed" ? "bg-bad-2 text-bad" : a.status === "rejected" ? "bg-line-2 text-muted" : "bg-good-2 text-good"}`}>{a.result}</div>}
        </div>
        <div className="space-y-3 border-t border-line bg-canvas p-5 md:border-l md:border-t-0">
          <div>
            <div className="kicker mb-1">Why they&apos;re asking</div>
            <div className="text-[12.5px] text-ink-2">{a.reason}</div>
          </div>
          <div>
            <div className="kicker mb-1">Good to know</div>
            <div className="text-[12.5px] text-ink-2">You can edit the email before approving it.</div>
          </div>
          {pending ? (
            <>
              <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note to employee (optional)" />
              <button className="btn btn-primary w-full justify-center" onClick={() => decide("approve")} disabled={!!busy}>{busy === "approve" ? <Spinner /> : <Check size={14} />} Approve & send</button>
              <button className="btn btn-ghost w-full justify-center" onClick={() => decide("reject")} disabled={!!busy}>{busy === "reject" ? <Spinner /> : <X size={14} />} Reject</button>
              <div className="flex items-center gap-1.5 text-[11.5px] text-faint"><Mail size={12} /> {state.provider.email === "smtp" ? "Sends from your connected email" : "Opens in your mail app, ready to send"}</div>
            </>
          ) : (
            <div className="text-[12px] text-muted">Resolved {a.resolvedAt ? timeAgo(a.resolvedAt, now) : ""}{a.note ? ` · “${a.note}”` : ""}</div>
          )}
        </div>
      </div>
    </div>
  );
}
