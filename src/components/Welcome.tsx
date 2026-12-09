"use client";

import { useEffect, useRef, useState } from "react";
import { Bot, CheckCircle2, Clock, Mail, MessagesSquare, Volume2, X } from "lucide-react";
import { useApp } from "./StateProvider";
import { JarvisMark } from "./ui";
import { speak, stopSpeaking } from "./voice";
import type { AppState } from "@/lib/types";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** Today's work in a few short lines, from live data (no AI call, so it is instant). */
export function todaysWork(s: AppState) {
  const name = (s.company?.founderName || "").split(" ")[0];
  const h = new Date().getHours();
  const hello = `${h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"}${name && name.toLowerCase() !== "founder" ? `, ${name}` : ""}`;
  const day = new Date(); day.setHours(0, 0, 0, 0);
  const lines: { icon: typeof Bot; text: string }[] = [];

  const done = s.missions.filter((m) => m.status === "completed" && (m.finishedAt || 0) >= day.getTime()).length;
  const running = s.missions.filter((m) => !["completed", "failed"].includes(m.status)).length;
  lines.push({ icon: CheckCircle2, text: running ? `${plural(running, "job")} in progress${done ? `, ${done} finished today` : ""}` : done ? `${plural(done, "job")} finished today` : "No jobs running yet. Give your team one." });

  if (s.integrations.some((i) => i.id === "email")) {
    const live = s.inbox.filter((e) => e.status !== "archived");
    const needs = live.filter((e) => e.analysis?.needsReply && e.status !== "replied").length;
    const ai = s.inbox.filter((e) => e.repliedBy === "ai" && (e.repliedAt || 0) >= day.getTime()).length;
    lines.push({ icon: Mail, text: `${needs ? `${plural(needs, "email")} need a reply` : "No emails need a reply"}${ai ? `, I answered ${ai}` : ""}` });
  }
  const pending = s.approvals.filter((a) => a.status === "pending").length;
  if (pending) lines.push({ icon: Clock, text: `${plural(pending, "thing")} waiting for your OK` });
  const chats = s.conversations.filter((c) => c.unread || c.status === "handoff").length;
  const bookings = s.appointments.filter((a) => a.status === "booked" && a.start > Date.now() && a.start - Date.now() < 86400_000).length;
  if (chats || bookings) lines.push({ icon: MessagesSquare, text: [chats && `${plural(chats, "customer chat")} need${chats === 1 ? "s" : ""} you`, bookings && `${plural(bookings, "booking")} in the next 24 hours`].filter(Boolean).join(", ") });

  const spoken = `${hello}. Here's today. ${lines.map((l) => l.text).join(". ")}.`;
  return { hello, lines, spoken };
}

/** JARVIS greets the founder once per visit and says today's work. No page tour. */
export function Welcome() {
  const { state } = useApp();
  const [show, setShow] = useState(false);
  const said = useRef(false);

  const say = (text: string) => {
    said.current = true;
    if (localStorage.getItem("rox-jarvis-voice") === "0") return;
    stopSpeaking();
    void speak(text);
  };

  // Once per visit (and again when "Brief me" is pressed).
  useEffect(() => {
    if (!state?.company) return;
    const open = () => { said.current = false; setShow(true); };
    const hide = () => setShow(false);
    window.addEventListener("rox-welcome", open);
    window.addEventListener("rox-dock-open", hide);
    let t: ReturnType<typeof setTimeout> | undefined;
    if (!sessionStorage.getItem("rox-welcomed")) t = setTimeout(() => { sessionStorage.setItem("rox-welcomed", "1"); open(); }, 700);
    return () => { window.removeEventListener("rox-welcome", open); window.removeEventListener("rox-dock-open", hide); if (t) clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!state?.company]);

  // Speak it. Browsers only allow sound after the first click or key press, so if it was
  // blocked we speak on the founder's first interaction instead.
  useEffect(() => {
    if (!show || !state) return;
    const { spoken } = todaysWork(state);
    let started = false;
    const u = typeof window !== "undefined" && "speechSynthesis" in window;
    if (u && !said.current) {
      const check = setTimeout(() => { started = window.speechSynthesis.speaking; if (!started) said.current = false; }, 600);
      say(spoken);
      const onFirst = () => { if (!said.current && show) say(spoken); };
      window.addEventListener("pointerdown", onFirst, { once: true });
      window.addEventListener("keydown", onFirst, { once: true });
      const auto = setTimeout(() => setShow(false), 25_000);
      return () => { clearTimeout(check); clearTimeout(auto); window.removeEventListener("pointerdown", onFirst); window.removeEventListener("keydown", onFirst); };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show]);

  if (!show || !state?.company) return null;
  const w = todaysWork(state);
  return (
    <div className="fade-in fixed bottom-24 right-4 z-[75] w-[min(360px,calc(100vw-32px))] rounded-2xl bg-night p-4 text-white shadow-2xl ring-1 ring-white/10 sm:right-6">
      <div className="flex items-start gap-3">
        <JarvisMark size={38} active />
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold">{w.hello} 👋</div>
          <div className="text-[12.5px] text-white/60">Here&apos;s today</div>
        </div>
        <button onClick={() => say(w.spoken)} title="Say it again" className="rounded-lg p-1.5 text-white/60 hover:bg-white/10 hover:text-white" aria-label="Say it again"><Volume2 size={15} /></button>
        <button onClick={() => { stopSpeaking(); setShow(false); }} className="rounded-lg p-1.5 text-white/60 hover:bg-white/10 hover:text-white" aria-label="Close"><X size={15} /></button>
      </div>
      <div className="mt-3 space-y-1.5">
        {w.lines.map((l, k) => (
          <div key={k} className="flex items-center gap-2.5 rounded-lg bg-white/[0.06] px-3 py-2 text-[13px]">
            <l.icon size={15} className="shrink-0 text-accent" /> {l.text}
          </div>
        ))}
      </div>
      <div className="mt-3 text-[12px] text-white/50">Tell me a job and I&apos;ll hand it to the right agent.</div>
    </div>
  );
}
