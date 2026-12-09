"use client";

import Link from "next/link";
import { use, useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronDown, Copy, Download, FileText, Printer, Globe, GitBranch, MessagesSquare, ShieldCheck, Sparkles, CheckCircle2, Circle, Loader2, AlertCircle } from "lucide-react";
import { useApp } from "@/components/StateProvider";
import { MissionGraph } from "@/components/MissionGraph";
import { ActorAvatar, Avatar, Badge, Markdown, actorName, fmtTokens, timeAgo, useNow, usd, ModelChip } from "@/components/ui";
import type { Mission, MissionTask } from "@/lib/types";

const STEP_TEXT: Record<string, string> = {
  pending: "Waiting to start",
  working: "Working on it…",
  review: "Getting a quality check…",
  revising: "Improving after feedback…",
  done: "Finished",
  failed: "Couldn't finish",
};

function StepIcon({ t }: { t: MissionTask }) {
  if (t.status === "done") return <CheckCircle2 size={20} className="shrink-0 text-good" />;
  if (t.status === "failed") return <AlertCircle size={20} className="shrink-0 text-bad" />;
  if (t.status === "pending") return <Circle size={20} className="shrink-0 text-line" />;
  return <Loader2 size={20} className="shrink-0 animate-spin text-accent-ink" />;
}

export default function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { state, toast } = useApp();
  const now = useNow(10000);
  const [open, setOpen] = useState<string | null>(null);
  const [showGraph, setShowGraph] = useState(false);
  const [showChat, setShowChat] = useState(true);
  const feed = useRef<HTMLDivElement>(null);
  const docRef = useRef<HTMLDivElement>(null);
  const fromState = state?.missions.find((m) => m.id === id);
  // Older jobs come trimmed in the fromState state: load the full one when it's opened.
  const [fullM, setFullM] = useState<Mission | null>(null);
  useEffect(() => {
    if (!fromState?.lite) { setFullM(null); return; }
    let on = true;
    void fetch(`/api/missions/${id}`, { cache: "no-store" }).then((r) => r.ok ? r.json() : null).then((m) => { if (on && m) setFullM(m as Mission); }).catch(() => undefined);
    return () => { on = false; };
  }, [id, fromState?.lite, fromState?.status]);
  const mission = fromState?.lite ? fullM || fromState : fromState;

  function exportDoc(kind: "word" | "md" | "print") {
    if (!mission) return;
    const name = (mission.goal.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "deliverable");
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${name}</title><style>body{font-family:Segoe UI,Arial,sans-serif;max-width:780px;margin:40px auto;padding:0 24px;color:#1a1a2e;line-height:1.6}h1,h2,h3{color:#312e81}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:6px 10px;text-align:left}code{background:#f1f1f5;padding:1px 4px;border-radius:4px}</style></head><body>${docRef.current?.innerHTML || ""}<hr><p style="color:#888;font-size:12px">Produced by your AI team in ${state?.company?.name || "Roxten"} · ${new Date().toLocaleString()}</p></body></html>`;
    if (kind === "print") {
      const w = window.open("", "_blank");
      if (!w) return toast("Allow pop-ups to save as PDF", "err");
      w.document.write(html);
      w.document.close();
      w.focus();
      setTimeout(() => w.print(), 300);
      return;
    }
    const blob = kind === "md" ? new Blob([mission.deliverable], { type: "text/markdown" }) : new Blob(["﻿", html], { type: "application/msword" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${name}.${kind === "md" ? "md" : "doc"}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  const msgCount = mission?.messages.length || 0;

  useEffect(() => {
    feed.current?.scrollTo({ top: feed.current.scrollHeight, behavior: "smooth" });
  }, [msgCount, showChat]);

  if (!state) return null;
  if (!mission) {
    return <div className="panel p-10 text-center text-muted">This task was not found. <Link href="/missions" className="text-accent-ink">Back to tasks</Link></div>;
  }
  const { employees, approvals } = state;
  const done = mission.tasks.filter((t) => t.status === "done").length;
  const total = mission.tasks.length;
  const pct = mission.status === "completed" ? 100 : total ? Math.round((done / total) * 100) : 4;
  const pendingApprovals = approvals.filter((a) => mission.approvalIds.includes(a.id) && a.status === "pending");
  const live = ["planning", "running", "reviewing"].includes(mission.status);
  const headline =
    mission.status === "planning" ? "JARVIS is planning who does what…" :
    mission.status === "running" ? `Your team is working: ${done} of ${total} steps done` :
    mission.status === "reviewing" ? "Almost done. Putting the final result together…" :
    mission.status === "awaiting_approval" ? "The result is ready. One thing needs your OK." :
    mission.status === "completed" ? "Done! Here's your result." : "Something went wrong.";

  return (
    <div className="fade-in">
      <Link href="/missions" className="mb-4 inline-flex items-center gap-1.5 text-[13.5px] text-muted hover:text-ink"><ArrowLeft size={15} /> All tasks</Link>

      <div className="panel mb-5 p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h1 className="text-[21px] font-bold leading-snug tracking-tight sm:text-[24px]">{mission.goal}</h1>
            <p className="mt-1.5 flex items-center gap-2 text-[14.5px] text-ink-2">
              {live && <Loader2 size={15} className="animate-spin text-accent-ink" />}
              {headline}
            </p>
            {(() => {
              const models = Array.from(new Set([...mission.tasks.flatMap((t) => [t.model, t.reviewerModel]), ...mission.messages.map((x) => x.model)].filter((x): x is string => !!x)));
              return models.length > 1 ? (
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px] text-muted">
                  <span className="font-semibold text-ink">{models.length} AI models worked together:</span>
                  {models.map((x) => <ModelChip key={x} model={x} />)}
                </div>
              ) : null;
            })()}
          </div>
          <Badge s={mission.status} />
        </div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-line-2">
          <div className={`h-full rounded-full transition-all duration-700 ${mission.status === "failed" ? "bg-bad" : mission.status === "completed" ? "bg-good" : "bg-accent"}`} style={{ width: `${pct}%` }} />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button onClick={() => setShowGraph((v) => !v)} className={`chip ${showGraph ? "chip-active" : ""}`}><GitBranch size={14} /> {showGraph ? "Hide" : "Show"} flow diagram</button>
          <button onClick={() => setShowChat((v) => !v)} className={`chip ${showChat ? "chip-active" : ""}`}><MessagesSquare size={14} /> Team chat ({mission.messages.length})</button>
          <span className="ml-auto text-[12px] text-faint">Started {timeAgo(mission.createdAt, now)} · {fmtTokens(mission.tokens)} tokens · {usd(mission.cost)}</span>
        </div>
      </div>

      {mission.error && <div className="mb-5 rounded-2xl border border-red-200 bg-bad-2 px-4 py-3 text-[14px] text-bad">{mission.error}</div>}

      {pendingApprovals.length > 0 && (
        <Link href="/approvals" className="mb-5 flex items-center gap-3 rounded-2xl border border-[#fed7aa] bg-[#fff7ed] px-4 py-3.5 text-[14px] text-[#9a3412] transition hover:shadow-md">
          <ShieldCheck size={20} className="shrink-0" />
          <span className="flex-1"><b>{actorName(pendingApprovals[0].employeeId, employees)}</b> wants to send an email. Nothing is sent until you approve it.</span>
          <span className="shrink-0 rounded-xl bg-accent px-3 py-1.5 text-[13px] font-semibold text-white">Review</span>
        </Link>
      )}

      {showGraph && total > 0 && (
        <div className="panel nowheel fade-in mb-5 h-[340px] overflow-hidden">
          <MissionGraph mission={mission} employees={employees} selectedId={open} onSelect={setOpen} />
        </div>
      )}

      <div className={`grid grid-cols-1 gap-5 ${showChat ? "lg:grid-cols-[minmax(0,1fr)_380px]" : ""}`}>
        <div className="min-w-0 space-y-5">
          <section className="panel">
            <div className="px-5 pb-2 pt-5">
              <h2 className="text-[16px] font-semibold">Who&apos;s doing what</h2>
              {mission.summary && <p className="mt-0.5 text-[13px] text-muted">{mission.summary}</p>}
            </div>
            {total === 0 ? (
              <div className="flex items-center gap-3 px-5 pb-6 pt-2 text-[14px] text-muted"><Loader2 size={16} className="animate-spin text-accent-ink" /> Choosing the right people for this…</div>
            ) : (
              <div className="px-2 pb-2">
                {mission.tasks.map((t) => {
                  const emp = employees.find((e) => e.id === t.assigneeId);
                  const isOpen = open === t.id;
                  return (
                    <div key={t.id} className={`rounded-xl transition-colors ${isOpen ? "bg-canvas" : ""}`}>
                      <button onClick={() => setOpen(isOpen ? null : t.id)} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left hover:bg-canvas">
                        <StepIcon t={t} />
                        {emp ? <Avatar name={emp.name} color={emp.color} size={34} /> : <div className="h-[34px] w-[34px] shrink-0 rounded-full bg-line" />}
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[14.5px] font-medium">{t.title}</div>
                          <div className="truncate text-[12.5px] text-muted">
                            {emp ? emp.name.split(" ")[0] : "Former employee"} · {STEP_TEXT[t.status]}
                            {t.attempts > 1 && t.status === "done" ? " (improved after feedback)" : ""}
                          </div>
                          {(t.model || t.reviewerId) && (
                            <div className="mt-1 flex flex-wrap items-center gap-1 text-[11.5px] text-faint">
                              {t.model && <>Made with <ModelChip model={t.model} /></>}
                              {t.reviewerId && t.reviewerModel && <> · checked by {t.reviewerId === "reviewer" ? "Quality check" : actorName(t.reviewerId, employees)} on <ModelChip model={t.reviewerModel} /></>}
                            </div>
                          )}
                        </div>
                        {t.reviewScore !== null && t.status === "done" && <span className="hidden rounded-full bg-good-2 px-2 py-0.5 text-[12px] font-medium text-good sm:inline">★ {t.reviewScore.toFixed(1)}</span>}
                        <ChevronDown size={17} className={`shrink-0 text-faint transition-transform ${isOpen ? "rotate-180" : ""}`} />
                      </button>
                      {isOpen && (
                        <div className="fade-in px-4 pb-5 pt-1 sm:pl-[88px]">
                          {t.reviewFeedback.length > 0 && (
                            <div className="mb-3 rounded-xl bg-warn-2 px-3 py-2 text-[13px] text-warn"><b>The quality check asked for changes:</b> {t.reviewFeedback.join(" ")}</div>
                          )}
                          {t.sources.length > 0 && <div className="mb-1 text-[12.5px] text-muted">Used company files: {t.sources.join(", ")}</div>}
                          {t.web && t.web.length > 0 && <div className="mb-3 flex flex-wrap items-center gap-1.5 text-[12.5px] text-muted"><Globe size={12} /> Web sources: {t.web.map((w, i) => <a key={w.url} href={w.url} target="_blank" rel="noreferrer" className="text-accent-ink hover:underline">[W{i + 1}] {w.title}</a>)}</div>}
                          {t.error && <div className="mb-3 rounded-xl bg-bad-2 px-3 py-2 text-[13px] text-bad">{t.error}</div>}
                          {t.output ? <Markdown text={t.output} /> : <div className="text-[13.5px] text-muted">{t.status === "pending" ? "This step starts when the steps before it are done." : "Working on it…"}</div>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="panel">
            <div className="flex items-center justify-between px-5 pb-2 pt-5 sm:px-6">
              <h2 className="flex items-center gap-2 text-[16px] font-semibold"><Sparkles size={16} className="text-accent-ink" /> Final result</h2>
              {mission.deliverable && (
                <div className="flex flex-wrap justify-end gap-1.5">
                  <button className="btn btn-ghost h-9" onClick={() => { void navigator.clipboard.writeText(mission.deliverable); toast("Copied to clipboard"); }}><Copy size={14} /> Copy</button>
                  <button className="btn btn-ghost h-9" onClick={() => exportDoc("word")}><FileText size={14} /> Word</button>
                  <button className="btn btn-ghost h-9" onClick={() => exportDoc("md")}><Download size={14} /> .md</button>
                  <button className="btn btn-ghost h-9" onClick={() => exportDoc("print")}><Printer size={14} /> PDF</button>
                </div>
              )}
            </div>
            <div className="px-5 pb-6 sm:px-6" ref={docRef}>
              {mission.deliverable ? (
                <Markdown text={mission.deliverable} />
              ) : (
                <div className="flex flex-col items-center gap-2 py-12 text-center text-[14px] text-muted">
                  {mission.status === "failed" ? "No result, because the task failed." : <><Loader2 size={20} className="animate-spin text-accent-ink" /> Your result will show up here as soon as the team is done.</>}
                </div>
              )}
            </div>
          </section>
        </div>

        {showChat && (
          <section className="panel flex max-h-[600px] flex-col lg:sticky lg:top-4 lg:max-h-[calc(100dvh-110px)]">
            <div className="flex items-center justify-between px-5 pb-3 pt-5">
              <h2 className="text-[16px] font-semibold">Team chat</h2>
              {live && <span className="flex items-center gap-1.5 text-[12.5px] font-medium text-accent-ink"><span className="h-2 w-2 rounded-full bg-accent pulse" /> Live</span>}
            </div>
            <div ref={feed} className="flex-1 space-y-3.5 overflow-y-auto px-5 pb-5">
              {mission.messages.map((m) => (
                <div key={m.id} className="fade-in flex gap-2.5">
                  <ActorAvatar id={m.fromId} employees={employees} size={30} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-1.5 text-[12.5px]">
                      <span className="font-semibold text-ink">{m.fromId === "reviewer" ? "Quality check" : actorName(m.fromId, employees)}</span>
                      <span className="truncate text-faint">to {m.toId === "reviewer" ? "Quality check" : actorName(m.toId, employees)}</span>
                      <ModelChip model={m.model} className="ml-auto" />
                    </div>
                    <div className={`mt-1 rounded-2xl rounded-tl-md px-3.5 py-2.5 text-[13.5px] leading-relaxed ${m.kind === "review" ? (m.text.startsWith("Approved") ? "bg-good-2 text-good" : "bg-warn-2 text-warn") : m.kind === "question" ? "bg-accent-2 text-accent-ink" : "bg-canvas text-ink-2"}`}>
                      {m.text}
                    </div>
                  </div>
                </div>
              ))}
              {live && <div className="pl-10"><span className="typing text-faint"><span>•</span><span>•</span><span>•</span></span></div>}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
