"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Pause, Play, X } from "lucide-react";
import { useApp } from "./StateProvider";
import { JarvisMark } from "./ui";
import { speak, stopSpeaking } from "./voice";
import type { AppState } from "@/lib/types";

/**
 * JARVIS guided tour: goes to a page, darkens everything except the parts it is talking
 * about (one or many boxes), says one short line, then moves on. Skip / Back / Next / Pause.
 */
export interface TourStep {
  href?: string;
  targets?: string[]; // data-tour names; every match is lit up (max 5)
  event?: { name: string; detail?: unknown }; // e.g. switch a filter before lighting things up
  title?: string;
  text: string;
}

export function startTour(steps: TourStep[]) {
  window.dispatchEvent(new CustomEvent<TourStep[]>("rox-tour", { detail: steps }));
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** The quick daily update: built from live data, no AI call, so it starts instantly. */
export function buildBriefing(s: AppState): TourStep[] {
  const name = (s.company?.founderName || "").split(" ")[0];
  const h = new Date().getHours();
  const hi = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  const steps: TourStep[] = [{ href: "/", targets: ["home-ask"], title: "Your update", text: `${hi}${name && name.toLowerCase() !== "founder" ? `, ${name}` : ""}. Here's what's happening, in under 30 seconds.` }];

  if (s.integrations.some((i) => i.id === "email")) {
    const live = s.inbox.filter((e) => e.status !== "archived");
    const needs = live.filter((e) => e.analysis?.needsReply && e.status !== "replied").length;
    const high = live.filter((e) => e.analysis?.priority === "high").length;
    const pending = new Set(s.approvals.filter((a) => a.status === "pending").map((a) => a.id));
    const waiting = s.inbox.filter((e) => e.approvalId && pending.has(e.approvalId)).length;
    const ai = s.inbox.filter((e) => e.repliedBy === "ai").length;
    steps.push({ href: "/email", targets: ["email-needs", "email-ai"], title: "Email", text: `${needs ? `${plural(needs, "email")} need a reply.` : "No emails need a reply."} ${ai ? `I've already answered ${plural(ai, "simple email")} for you.` : "Simple ones get answered for you automatically."}` });
    if (waiting) steps.push({ href: "/email", targets: ["email-queue"], title: "Waiting for you", text: `${plural(waiting, "reply")} ${waiting === 1 ? "is" : "are"} written and waiting for your OK. Just press Send.` });
    if (high) steps.push({ href: "/email", event: { name: "rox-email-filter", detail: "high" }, targets: ["email-important"], title: "Important", text: `${plural(high, "email")} ${high === 1 ? "looks" : "look"} important. ${high === 1 ? "It's" : "They're"} lit up here.` });
  }

  const day = Date.now() - 86400_000;
  const done = s.missions.filter((m) => m.status === "completed" && (m.finishedAt || m.createdAt) > day).length;
  const active = s.missions.filter((m) => !["completed", "failed"].includes(m.status)).length;
  if (s.missions.length) steps.push({ href: "/missions", targets: active ? ["task-active"] : ["task-done"], title: "Tasks", text: `${active ? `${plural(active, "task")} ${active === 1 ? "is" : "are"} in progress.` : "No tasks running right now."} ${done ? `${plural(done, "task")} finished today.` : ""}`.trim() });

  const attention = s.conversations.filter((c) => c.unread || c.status === "handoff").length;
  const upcoming = s.appointments.filter((a) => a.status === "booked" && a.start > Date.now()).length;
  if (s.conversations.length || upcoming) steps.push({ href: "/customers", targets: attention ? ["chat-attention"] : ["customers-tabs"], title: "Customers", text: `${attention ? `${plural(attention, "customer chat")} need${attention === 1 ? "s" : ""} you.` : "Customer chats are all handled."} ${upcoming ? `${plural(upcoming, "booking")} coming up.` : ""}`.trim() });

  const other = s.approvals.filter((a) => a.status === "pending" && !s.inbox.some((e) => e.approvalId === a.id)).length;
  steps.push({ href: "/", targets: ["home-agents"], title: "That's it", text: `${other ? `${plural(other, "other thing")} need${other === 1 ? "s" : ""} your OK. ` : ""}Your team is on it. Ask me anything, any time.` });
  return steps;
}

type Box = { x: number; y: number; w: number; h: number };
const PAD = 8;

export function TourLayer() {
  const router = useRouter();
  const path = usePathname();
  const [steps, setSteps] = useState<TourStep[] | null>(null);
  const [i, setI] = useState(0);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [paused, setPaused] = useState(false);
  const [nonce, setNonce] = useState(0); // bumps to replay the current step after a pause
  const els = useRef<Element[]>([]);
  const token = useRef(0);
  const pausedRef = useRef(false);

  const end = useCallback(() => { token.current++; stopSpeaking(); setSteps(null); setBoxes([]); els.current = []; }, []);

  // Listen for tours started anywhere (JARVIS dock, buttons).
  useEffect(() => {
    const on = (e: Event) => { const s = (e as CustomEvent<TourStep[]>).detail; if (s?.length) { setPaused(false); setI(0); setSteps(s); } };
    window.addEventListener("rox-tour", on);
    return () => window.removeEventListener("rox-tour", on);
  }, []);

  const measure = useCallback(() => {
    setBoxes(els.current.map((el) => { const r = el.getBoundingClientRect(); return { x: r.left - PAD, y: r.top - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2 }; }).filter((b) => b.w > PAD * 2 && b.h > PAD * 2));
  }, []);

  useEffect(() => {
    if (!steps) return;
    const onMove = () => requestAnimationFrame(measure);
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    return () => { window.removeEventListener("resize", onMove); window.removeEventListener("scroll", onMove, true); };
  }, [steps, measure]);

  // Run the current step: go to the page, find + light up targets, speak, move on.
  useEffect(() => {
    if (!steps) return;
    const step = steps[i];
    if (!step) { end(); return; }
    const my = ++token.current;
    setBoxes([]);
    els.current = [];
    if (step.href && step.href !== path) router.push(step.href);
    (async () => {
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      if (step.event) { await wait(step.href && step.href !== path ? 500 : 0); window.dispatchEvent(new CustomEvent(step.event.name, { detail: step.event.detail })); }
      if (step.targets?.length) {
        const sel = step.targets.map((t) => `[data-tour="${t}"]`).join(",");
        for (let k = 0; k < 40 && my === token.current; k++) {
          const found = Array.from(document.querySelectorAll(sel)).slice(0, 5);
          if (found.length) { els.current = found; break; }
          await wait(100);
        }
        if (my !== token.current) return;
        els.current[0]?.scrollIntoView({ behavior: "smooth", block: "center" });
        await wait(450);
        if (my === token.current) measure();
      }
      if (my !== token.current) return;
      const words = step.text.split(/\s+/).length;
      await Promise.all([speak(step.text), wait(1400 + words * 260)]);
      if (my === token.current && !pausedRef.current) setI((x) => x + 1);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps, i, nonce]);

  useEffect(() => { pausedRef.current = paused; if (paused) stopSpeaking(); }, [paused]);

  useEffect(() => {
    if (!steps) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") end();
      if (e.key === "ArrowRight") { stopSpeaking(); setI((x) => x + 1); }
      if (e.key === "ArrowLeft") { stopSpeaking(); setI((x) => Math.max(0, x - 1)); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [steps, end]);

  if (!steps) return null;
  const step = steps[i];
  if (!step) return null;
  const vw = typeof window !== "undefined" ? window.innerWidth : 1200;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;

  // Put the caption under the lit area if it fits, else above, else at the bottom.
  const top = boxes.length ? Math.min(...boxes.map((b) => b.y)) : 0;
  const bottom = boxes.length ? Math.max(...boxes.map((b) => b.y + b.h)) : 0;
  const cardStyle: React.CSSProperties = !boxes.length ? { bottom: 32 } : vh - bottom > 200 ? { top: Math.min(bottom + 14, vh - 190) } : top > 200 ? { top: Math.max(top - 184, 12) } : { bottom: 24 };

  return (
    <div className="fixed inset-0 z-[90]" role="dialog" aria-label="JARVIS update">
      <svg className="absolute inset-0 h-full w-full" width={vw} height={vh}>
        <defs>
          <mask id="rox-tour-mask">
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            {boxes.map((b, k) => <rect key={k} x={b.x} y={b.y} width={b.w} height={b.h} rx="14" fill="black" style={{ transition: "all 300ms ease" }} />)}
          </mask>
        </defs>
        <rect x="0" y="0" width="100%" height="100%" fill="rgba(8,8,8,0.72)" mask="url(#rox-tour-mask)" />
        {boxes.map((b, k) => <rect key={k} x={b.x} y={b.y} width={b.w} height={b.h} rx="14" fill="none" stroke="#f0541a" strokeWidth="2.5" className="tour-ring" />)}
      </svg>

      <div className="fade-in absolute left-1/2 w-[min(460px,calc(100vw-32px))] -translate-x-1/2 rounded-2xl bg-night p-4 text-white shadow-2xl ring-1 ring-white/10" style={cardStyle}>
        <div className="flex items-start gap-3">
          <JarvisMark size={36} active={!paused} />
          <div className="min-w-0 flex-1">
            <div className="text-[11.5px] font-medium text-white/50">JARVIS · {step.title || "Update"} · {i + 1} of {steps.length}</div>
            <div className="mt-0.5 text-[15px] font-medium leading-snug">{step.text}</div>
          </div>
        </div>
        <div className="mt-3 flex items-center gap-1.5">
          <div className="mr-auto flex gap-1">{steps.map((_, k) => <span key={k} className={`h-1.5 rounded-full transition-all ${k === i ? "w-5 bg-accent" : k < i ? "w-1.5 bg-white/60" : "w-1.5 bg-white/20"}`} />)}</div>
          <button onClick={end} className="h-8 rounded-lg px-2.5 text-[12.5px] text-white/60 hover:bg-white/10 hover:text-white">Skip</button>
          <button onClick={() => { stopSpeaking(); setI((x) => Math.max(0, x - 1)); }} disabled={i === 0} className="flex h-8 w-8 items-center justify-center rounded-lg text-white/70 hover:bg-white/10 disabled:opacity-30" aria-label="Back"><ChevronLeft size={16} /></button>
          <button onClick={() => { if (paused) { setPaused(false); setNonce((n) => n + 1); } else setPaused(true); }} className="flex h-8 w-8 items-center justify-center rounded-lg text-white/70 hover:bg-white/10" aria-label={paused ? "Play" : "Pause"}>{paused ? <Play size={14} /> : <Pause size={14} />}</button>
          <button onClick={() => { stopSpeaking(); if (paused) setPaused(false); setI((x) => x + 1); }} className="flex h-8 items-center gap-1 rounded-lg bg-white px-3 text-[12.5px] font-semibold text-black hover:bg-white/90">{i === steps.length - 1 ? "Done" : <>Next <ChevronRight size={14} /></>}</button>
        </div>
      </div>
    </div>
  );
}
