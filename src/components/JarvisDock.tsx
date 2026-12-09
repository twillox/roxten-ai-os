"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Mic, MicOff, Play, Send, Volume2, VolumeX, X } from "lucide-react";

interface Notice { id: string; text: string; href: string }
import { startTour, type TourStep } from "./Tour";
import type { AppState } from "@/lib/types";
import { useApp } from "./StateProvider";
import { JarvisMark, Spinner } from "./ui";
import { canListen, canSpeak, listenOnce, speak, stopSpeaking } from "./voice";

interface Line { id: number; from: "you" | "jarvis"; text: string; href?: string }
interface CmdResult { type: string; text: string; missionId?: string; employeeIds?: string[] }

const HINTS = ["Give me my update", "Show me my emails", "What is my team working on?", "Write this week's sales report"];

/** "Show me / open / take me to X" → JARVIS walks there and lights it up. */
const PLACES: { re: RegExp; step: (s: AppState) => TourStep }[] = [
  { re: /important|urgent/i, step: (s) => {
    const n = s.inbox.filter((e) => e.status !== "archived" && e.analysis?.priority === "high").length;
    return n ? { href: "/email", event: { name: "rox-email-filter", detail: "high" }, targets: ["email-important"], title: "Important email", text: `Here ${n === 1 ? "is your 1 important email" : `are your ${n} important emails`}.` }
      : { href: "/email", targets: ["email-important-count"], title: "Important email", text: "No important emails right now." };
  } },
  { re: /waiting|approv|my ok|queue/i, step: (s) => ({ href: "/email", targets: ["email-queue"], title: "Waiting for you", text: `Here's what's waiting for your OK. ${s.approvals.filter((a) => a.status === "pending").length} in total.` }) },
  { re: /e-?mail|inbox|mail/i, step: () => ({ href: "/email", targets: ["email-stats"], title: "Email", text: "Here's your inbox at a glance." }) },
  { re: /task|job|mission|working on/i, step: () => ({ href: "/missions", targets: ["task-active", "task-done"], title: "Tasks", text: "Here's everything your team is working on." }) },
  { re: /chat|customer|booking|appointment/i, step: () => ({ href: "/customers", targets: ["customers-list", "customers-tabs"], title: "Customers", text: "Here are your customer chats and bookings." }) },
  { re: /agent|team|employee|staff/i, step: () => ({ href: "/", targets: ["home-agents"], title: "Your team", text: "Here's your AI team and what each agent is doing." }) },
];
const SHOW = /^(please\s+)?(show|open|go to|take me to|navigate to|where (is|are)|bring up|let me see)\b/i;
const BRIEF = /\b(update|brief|briefing|what'?s (happening|going on|new)|catch me up|summary of (today|my day))\b/i;

/** JARVIS: always-available voice + text assistant, docked bottom-right on every page. */
export function JarvisDock() {
  const { state, api } = useApp();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [voice, setVoice] = useState(true);
  const [handsFree, setHandsFree] = useState(false);
  const stopRef = useRef<() => void>(() => {});
  const feed = useRef<HTMLDivElement>(null);
  const seen = useRef<Map<string, string>>(new Map());
  const n = useRef(0);
  const busyRef = useRef(false); // state updates are async; this blocks a second request instantly

  useEffect(() => {
    const v = localStorage.getItem("rox-jarvis-voice");
    if (v) setVoice(v === "1");
  }, []);
  useEffect(() => { if (open) window.dispatchEvent(new Event("rox-dock-open")); }, [open]);
  useEffect(() => { feed.current?.scrollTo({ top: feed.current.scrollHeight, behavior: "smooth" }); }, [lines, busy]);

  // Jobs JARVIS just started: once the plan is ready, say who got the job.
  const watching = useRef<Set<string>>(new Set());
  useEffect(() => {
    const on = (e: Event) => watching.current.add((e as CustomEvent<string>).detail);
    window.addEventListener("rox-mission-started", on);
    return () => window.removeEventListener("rox-mission-started", on);
  }, []);

  // Finished work is NOT read out on its own. It becomes a "JARVIS wants to speak" notice.
  const [notices, setNotices] = useState<Notice[]>([]);
  useEffect(() => {
    if (!state) return;
    const first = seen.current.size === 0;
    for (const m of state.missions) {
      if (watching.current.has(m.id) && m.status !== "planning" && m.tasks.length) {
        watching.current.delete(m.id);
        const who = Array.from(new Set(m.tasks.map((t) => t.assigneeId))).map((id) => state.employees.find((e) => e.id === id)).filter((e): e is NonNullable<typeof e> => !!e);
        const msg = who.length === 1
          ? `Right away. I'm giving this to ${who[0].name}, your ${who[0].role}.`
          : who.length > 1 ? `Right away. I'm putting ${who.slice(0, -1).map((e) => e.name).join(", ")} and ${who[who.length - 1].name} on this.` : "Right away. Your team is on it.";
        push("jarvis", msg, `/missions/${m.id}`);
        if (voice) { stopSpeaking(); void speak(msg); }
      }
      const prev = seen.current.get(m.id);
      seen.current.set(m.id, m.status);
      if (first || !prev || prev === m.status) continue;
      if (m.status === "completed" || m.status === "awaiting_approval" || m.status === "failed") {
        const lead = m.tasks[0] ? state.employees.find((e) => e.id === m.tasks[0].assigneeId)?.name : "";
        const job = m.goal.length > 70 ? `${m.goal.slice(0, 70).replace(/\s+\S*$/, "")}…` : m.goal;
        const msg = m.status === "completed" ? `${lead || "Your team"} finished: ${job}` : m.status === "failed" ? `A job didn't work out: ${job}` : `${job} is ready and needs your OK.`;
        setNotices((x) => [...x.filter((y) => y.id !== m.id), { id: m.id, text: msg, href: `/missions/${m.id}` }]);
      }
    }
    if (first) seen.current.set("__init", "1");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.missions]);

  async function hearNotices() {
    const list = notices;
    setNotices([]);
    for (const x of list) push("jarvis", x.text, x.href);
    stopSpeaking();
    for (const x of list) await speak(x.text);
  }

  if (!state?.company || path === "/setup") return null;

  function push(from: Line["from"], t: string, href?: string) {
    setLines((l) => [...l.slice(-40), { id: ++n.current, from, text: t, href }]);
  }

  async function ask(q: string, spoken = false) {
    const t = q.trim();
    if (!t || busyRef.current) return;
    setText("");
    push("you", t);
    // Walk-and-show requests are handled right here: instant, no AI call needed.
    if (state && BRIEF.test(t) && !SHOW.test(t)) { push("jarvis", "Here's today."); setOpen(false); window.dispatchEvent(new Event("rox-welcome")); return; }
    const place = state && SHOW.test(t) ? PLACES.find((p) => p.re.test(t)) : undefined;
    if (state && place) { push("jarvis", "Taking you there."); setOpen(false); startTour([place.step(state)]); return; }
    busyRef.current = true;
    setBusy(true);
    try {
      const r = await api<CmdResult>("/api/command", { body: { text: t } });
      const href = r.missionId ? `/missions/${r.missionId}` : r.employeeIds?.length ? `/employees/${r.employeeIds[0]}` : undefined;
      if (r.type === "mission" && r.missionId) {
        // The agent is named (and spoken) as soon as the plan is ready, see above.
        watching.current.add(r.missionId);
        push("jarvis", "On it. Picking the right agent…", href);
      } else {
        push("jarvis", r.text, href);
        // Only talk back when the founder talked to JARVIS. Typed questions get a typed answer.
        if (voice && spoken) await speak(r.text);
      }
      if (handsFree && spoken) listen();
    } catch (e) {
      push("jarvis", (e as Error).message);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function listen() {
    if (listening) { stopRef.current(); return; }
    stopSpeaking();
    setListening(true);
    stopRef.current = listenOnce((t) => void ask(t, true), (err) => {
      setListening(false);
      if (err) push("jarvis", err);
    });
  }

  function toggleVoice() {
    setVoice((v) => {
      localStorage.setItem("rox-jarvis-voice", v ? "0" : "1");
      if (v) stopSpeaking();
      return !v;
    });
  }

  return (
    <>
      {open && (
        <div className="fade-in fixed bottom-24 right-4 z-[70] flex h-[min(560px,calc(100vh-140px))] w-[min(380px,calc(100vw-32px))] flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-2xl sm:right-6">
          <div className="flex items-center gap-2.5 bg-night px-4 py-3 text-white">
            <JarvisMark size={36} active={busy || listening} />
            <div className="min-w-0 flex-1 leading-tight">
              <div className="text-[14px] font-semibold">JARVIS</div>
              <div className="text-[11.5px] opacity-80">{listening ? "Listening…" : busy ? "Working on it…" : "Your AI chief of staff"}</div>
            </div>
            <button onClick={() => { setOpen(false); window.dispatchEvent(new Event("rox-welcome")); }} title="Today's update" className="flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11.5px] font-semibold hover:bg-white/20"><Play size={11} /> Brief me</button>
            {canSpeak() && <button onClick={toggleVoice} title={voice ? "Mute replies" : "Speak replies"} className="rounded-lg p-1.5 hover:bg-white/15">{voice ? <Volume2 size={16} /> : <VolumeX size={16} />}</button>}
            <button onClick={() => setOpen(false)} className="rounded-lg p-1.5 hover:bg-white/15" aria-label="Close JARVIS"><X size={16} /></button>
          </div>

          <div ref={feed} className="flex-1 space-y-2.5 overflow-y-auto bg-canvas p-3">
            {lines.length === 0 && (
              <div className="p-2 text-center">
                <div className="text-[13px] text-ink-2">Ask me anything or give an order. I&apos;ll delegate it to your AI agents.</div>
                <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                  {HINTS.map((h) => <button key={h} className="chip" onClick={() => void ask(h)}>{h}</button>)}
                </div>
              </div>
            )}
            {lines.map((l) => (
              <div key={l.id} className={`flex ${l.from === "you" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-[13px] leading-relaxed ${l.from === "you" ? "bg-ink text-white" : "bg-white text-ink shadow-sm"}`}>
                  {l.text}
                  {l.href && <Link href={l.href} onClick={() => setOpen(false)} className="mt-1 block text-[12px] font-semibold text-accent-ink hover:underline">Open →</Link>}
                </div>
              </div>
            ))}
            {busy && <div className="flex"><div className="rounded-2xl bg-white px-3 py-2 shadow-sm"><Spinner /></div></div>}
          </div>

          <div className="border-t border-line p-2.5">
            {canListen() && (
              <label className="mb-2 flex items-center gap-2 px-1 text-[11.5px] text-muted">
                <input type="checkbox" checked={handsFree} onChange={(e) => setHandsFree(e.target.checked)} /> Hands-free (keep listening after each reply)
              </label>
            )}
            <form onSubmit={(e) => { e.preventDefault(); void ask(text); }} className="flex items-center gap-2">
              {canListen() && (
                <button type="button" onClick={listen} className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${listening ? "animate-pulse bg-bad text-white" : "bg-accent-2 text-accent-ink hover:brightness-95"}`} aria-label="Talk to JARVIS">
                  {listening ? <MicOff size={18} /> : <Mic size={18} />}
                </button>
              )}
              <input className="input flex-1" value={text} onChange={(e) => setText(e.target.value)} placeholder="Type or tap the mic…" />
              <button className="btn btn-accent h-10 w-10 justify-center p-0" disabled={busy || !text.trim()} aria-label="Send"><Send size={16} /></button>
            </form>
          </div>
        </div>
      )}

      {notices.length > 0 && !open && (
        <div className="fade-in fixed bottom-[84px] right-4 z-[70] w-[min(300px,calc(100vw-32px))] rounded-2xl bg-night p-3 text-white shadow-2xl ring-1 ring-white/10 sm:right-6">
          <div className="flex items-center gap-2.5">
            <JarvisMark size={30} active />
            <div className="min-w-0 flex-1 leading-tight">
              <div className="text-[13.5px] font-semibold">JARVIS wants to speak</div>
              <div className="truncate text-[12px] text-white/60">{notices.length === 1 ? notices[0].text : `${notices.length} updates for you`}</div>
            </div>
          </div>
          <div className="mt-2.5 flex gap-2">
            <button onClick={() => void hearNotices()} className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-white text-[12.5px] font-semibold text-black hover:bg-white/90"><Volume2 size={13} /> Let him speak</button>
            <button onClick={() => { for (const x of notices) push("jarvis", x.text, x.href); setNotices([]); }} className="h-8 rounded-lg px-3 text-[12.5px] text-white/70 hover:bg-white/10 hover:text-white">Later</button>
          </div>
        </div>
      )}

      <button
        onClick={() => setOpen((o) => !o)}
        onDoubleClick={() => { setOpen(true); listen(); }}
        title="JARVIS (double-click to talk)"
        className={`fixed bottom-5 right-4 z-[70] flex h-14 w-14 items-center justify-center rounded-full bg-ink text-white shadow-xl transition hover:scale-105 sm:right-6 ${busy || listening ? "agent-glow" : ""}`}
        aria-label="Open JARVIS"
      >
        {open ? <X size={22} /> : listening ? <Mic size={22} /> : <JarvisMark size={56} active={busy} />}
        {!open && (notices.length
          ? <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 animate-bounce items-center justify-center rounded-full border-2 border-white bg-accent px-1 text-[10.5px] font-bold">{notices.length}</span>
          : <span className="absolute -top-0.5 right-0.5 h-3 w-3 rounded-full border-2 border-white bg-good" />)}
      </button>
    </>
  );
}
