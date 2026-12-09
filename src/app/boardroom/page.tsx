"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, AtSign, Check, CornerUpLeft, Gavel, ListChecks, Pause, Play, Plus, Presentation, Square, Volume2, VolumeX, X, Zap } from "lucide-react";
import { useApp } from "@/components/StateProvider";
import { ConnectAI } from "@/components/ConnectAI";
import { ActorAvatar, Avatar, Empty, PageHeader, Spinner, actorName, timeAgo, useNow, ModelChip } from "@/components/ui";
import { canSpeak, speak, stopSpeaking } from "@/components/voice";
import { isLeadership } from "@/lib/roles";
import type { Employee, Meeting, MeetingTurn } from "@/lib/types";

const TOPICS = [
  "Should we launch a subscription box next month?",
  "How do we double sales in the next 90 days?",
  "Where should we spend next month's marketing budget?",
];

/** Renders @mentions as highlighted tags. */
function RichText({ text, employees, mine }: { text: string; employees: Employee[]; mine?: boolean }) {
  const names = employees.map((e) => e.name).sort((a, b) => b.length - a.length);
  const re = new RegExp(`(@(?:${["Founder", "everyone", "all", "team", ...names].map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")}))`, "gi");
  return (
    <>
      {text.split(re).map((part, i) =>
        re.test(part) && part.startsWith("@") ? (
          <span key={i} className={`rounded-md px-1 font-semibold ${mine ? "bg-white/15 text-white" : /@founder/i.test(part) ? "bg-accent-2 text-accent-ink" : "bg-sky-2 text-sky"}`}>{/@founder/i.test(part) ? "@You" : part}</span>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

export default function BoardroomPage() {
  const { state, api, toast } = useApp();
  const now = useNow(15000);
  const [topic, setTopic] = useState("");
  const [picked, setPicked] = useState<string[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [voiceOn, setVoiceOn] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<MeetingTurn | null>(null);
  const [mentionQ, setMentionQ] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const spoken = useRef<Set<string>>(new Set());
  const feed = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  const employees = state?.employees || [];
  const internal = employees.filter((e) => e.kind !== "external");
  const meetings = state?.meetings || [];
  const chosen = picked ?? internal.filter((e) => isLeadership(e.role)).slice(0, 4).map((e) => e.id);
  const meeting: Meeting | null = creating ? null : meetings.find((m) => m.id === selected) || meetings[0] || null;
  const turnCount = meeting?.turns.length || 0;
  const members = useMemo(() => (meeting ? meeting.participantIds.map((id) => employees.find((e) => e.id === id)).filter((e): e is Employee => !!e) : []), [meeting, employees]);

  useEffect(() => {
    feed.current?.scrollTo({ top: feed.current.scrollHeight, behavior: "smooth" });
  }, [turnCount, meeting?.id, meeting?.speakingId]);

  // Read new messages aloud live when voice is on.
  useEffect(() => {
    if (!voiceOn || !meeting) return;
    const fresh = meeting.turns.filter((t) => !spoken.current.has(t.id));
    fresh.forEach((t) => spoken.current.add(t.id));
    (async () => {
      for (const t of fresh) if (t.speakerId !== "founder") await speak(`${t.speakerId === "jarvis" ? "" : actorName(t.speakerId, employees) + ". "}${t.text}`, t.speakerId);
    })();
  }, [turnCount, voiceOn, meeting, employees]);

  useEffect(() => () => stopSpeaking(), []);

  if (!state) return null;

  const toggle = (id: string) => setPicked((p) => {
    const cur = p ?? chosen;
    return cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id].slice(0, 6);
  });

  async function start(t = topic) {
    if (!t.trim()) return toast("Give the meeting a topic", "err");
    if (chosen.length < 2) return toast("Pick at least 2 AI agents", "err");
    setBusy(true);
    try {
      const r = await api<{ id: string }>("/api/boardroom", { body: { action: "start", topic: t, participantIds: chosen } });
      setSelected(r.id);
      setCreating(false);
      setTopic("");
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  }

  async function act(action: "pause" | "wrap") {
    if (!meeting) return;
    try {
      await api("/api/boardroom", { body: { action, meetingId: meeting.id } });
      if (action === "wrap") toast("JARVIS is writing up decisions and action items", "info");
    } catch (e) {
      toast((e as Error).message, "err");
    }
  }

  async function send() {
    if (!meeting || !text.trim() || sending) return;
    setSending(true);
    const msg = text;
    setText("");
    const reply = replyTo;
    setReplyTo(null);
    setMentionQ(null);
    try {
      await api("/api/boardroom", { body: { action: "message", meetingId: meeting.id, text: msg, replyTo: reply?.id || null } });
    } catch (e) {
      setText(msg);
      toast((e as Error).message, "err");
    } finally {
      setSending(false);
      box.current?.focus();
    }
  }

  async function execute(index?: number) {
    if (!meeting) return;
    try {
      const r = await api<{ missionIds: string[] }>("/api/boardroom", { body: { action: "execute", meetingId: meeting.id, index } });
      toast(r.missionIds.length ? `${r.missionIds.length} task${r.missionIds.length > 1 ? "s" : ""} assigned. Your agents are on it.` : "Already assigned", "info");
    } catch (e) {
      toast((e as Error).message, "err");
    }
  }

  async function playAll() {
    if (!meeting) return;
    if (playing) {
      stopSpeaking();
      setPlaying(false);
      return;
    }
    setPlaying(true);
    for (const t of meeting.turns) {
      if (!canSpeak()) break;
      if (t.speakerId !== "founder") await speak(`${t.speakerId === "jarvis" ? "" : actorName(t.speakerId, employees) + ". "}${t.text}`, t.speakerId);
    }
    setPlaying(false);
  }

  function onType(v: string) {
    setText(v);
    const m = v.slice(0, box.current?.selectionStart ?? v.length).match(/@(\w*)$/);
    setMentionQ(m ? m[1].toLowerCase() : null);
  }

  function insertMention(name: string) {
    const el = box.current;
    const pos = el?.selectionStart ?? text.length;
    const before = text.slice(0, pos).replace(/@\w*$/, "");
    const next = `${before}@${name} ${text.slice(pos)}`;
    setText(next);
    setMentionQ(null);
    requestAnimationFrame(() => {
      el?.focus();
      const c = before.length + name.length + 2;
      el?.setSelectionRange(c, c);
    });
  }

  const mentionOptions = mentionQ === null ? [] : [...members.map((e) => ({ name: e.name, sub: e.role, id: e.id })), { name: "everyone", sub: "All agents in this meeting", id: "all" }].filter((o) => o.name.toLowerCase().startsWith(mentionQ));
  const talking = meeting?.status === "running" && meeting.speakingId ? meeting.speakingId : null;
  const asker = meeting?.status === "waiting" && meeting.waitingOn ? employees.find((e) => e.id === meeting.waitingOn) : null;
  const numberOf = (id: string) => (meeting ? meeting.turns.findIndex((t) => t.id === id) + 1 : 0);

  return (
    <div className="fade-in">
      <PageHeader
        title="Team meetings" kicker="Group chat"
        subtitle="Chat with your agents as a group. Tag anyone with @."
        actions={canSpeak() ? (
          <button className={`chip ${voiceOn ? "chip-active" : ""}`} onClick={() => { setVoiceOn((v) => !v); if (voiceOn) stopSpeaking(); else meeting?.turns.forEach((t) => spoken.current.add(t.id)); }}>
            {voiceOn ? <Volume2 size={14} /> : <VolumeX size={14} />} {voiceOn ? "Voices on" : "Voices off"}
          </button>
        ) : null}
      />
      <div className="mb-5"><ConnectAI /></div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        <div className="space-y-4">
          <button className="btn btn-accent w-full justify-center" onClick={() => setCreating(true)}><Plus size={15} /> New meeting</button>
          {meetings.length > 0 && (
            <section className="panel p-2">
              <div className="kicker px-3 pb-1 pt-3">Your meetings</div>
              {meetings.map((m) => {
                const live = m.status === "running";
                const yourTurn = m.status === "waiting" && !!m.waitingOn;
                return (
                  <button key={m.id} onClick={() => { setSelected(m.id); setCreating(false); }} className={`block w-full rounded-xl px-3 py-2.5 text-left transition hover:bg-canvas ${meeting?.id === m.id ? "bg-canvas" : ""}`}>
                    <div className="flex items-center gap-2">
                      <div className="min-w-0 flex-1 truncate text-[13.5px] font-medium">{m.topic}</div>
                      {live && <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-accent" />}
                      {yourTurn && <span className="shrink-0 rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-bold text-white">YOU</span>}
                    </div>
                    <div className="text-[11.5px] text-faint">{m.participantIds.length} agents · {timeAgo(m.turns[m.turns.length - 1]?.at || m.createdAt, now)} · {live ? "talking now" : yourTurn ? "waiting for you" : m.status === "done" ? "wrapped up" : "open"}</div>
                  </button>
                );
              })}
            </section>
          )}
        </div>

        {creating || !meeting ? (
          meetings.length === 0 && !creating ? (
            <div className="space-y-4">
              <Empty title="No meetings yet" text="Start a chat with a few agents." />
              <div className="text-center"><button className="btn btn-accent" onClick={() => setCreating(true)}><Plus size={15} /> Start your first meeting</button></div>
            </div>
          ) : (
            <section className="panel fade-in p-6">
              <div className="mb-4 flex items-center gap-2 text-[16px] font-semibold"><Presentation size={17} className="text-accent-ink" /> New meeting</div>
              <label className="label">What should the team talk about?</label>
              <textarea className="input min-h-[84px] text-[14px]" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Should we open a second location?" autoFocus />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {TOPICS.map((t) => <button key={t} onClick={() => setTopic(t)} className="chip !py-1 !text-[12px]">{t}</button>)}
              </div>
              <label className="label mt-5">Who joins? <span className="font-normal text-faint">({chosen.length} selected, 2 to 6)</span></label>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {internal.map((e) => {
                  const on = chosen.includes(e.id);
                  return (
                    <button key={e.id} onClick={() => toggle(e.id)} className={`flex items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition ${on ? "border-ink bg-canvas" : "border-line hover:bg-line-2"}`}>
                      <Avatar name={e.name} color={e.color} size={30} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13.5px] font-medium">{e.name}</div>
                        <div className="truncate text-[11.5px] text-muted">{e.role}</div>
                      </div>
                      <span className={`flex h-5 w-5 items-center justify-center rounded-md border ${on ? "border-ink bg-ink text-white" : "border-line bg-white"}`}>{on && <Check size={13} />}</span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-5 flex gap-2">
                <button className="btn btn-primary" onClick={() => start()} disabled={busy || !topic.trim() || chosen.length < 2}>{busy ? <Spinner /> : <Gavel size={15} />} Start meeting</button>
                {meetings.length > 0 && <button className="btn btn-ghost" onClick={() => setCreating(false)}>Cancel</button>}
              </div>
            </section>
          )
        ) : (
          <div className="min-w-0 space-y-5">
            <section className="panel flex h-[calc(100dvh-230px)] min-h-[380px] flex-col overflow-hidden">
              {/* header */}
              <div className="border-b border-line px-5 py-3.5">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate font-display text-[17px] font-semibold leading-snug">{meeting.topic}</h2>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {members.map((e) => (
                        <button key={e.id} onClick={() => insertMention(e.name)} title={`Tag ${e.name}`} className={`flex items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2.5 text-[12px] transition hover:border-ink ${talking === e.id ? "border-accent bg-accent-2" : "border-line bg-white"}`}>
                          <Avatar name={e.name} color={e.color} size={20} />
                          <span className="font-medium">{e.name}</span>
                          <span className="hidden text-faint sm:inline">{e.role.replace(/^Chief (\w)\w+ Officer$/, "C$1O")}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {canSpeak() && <button className="btn btn-ghost h-8 px-2.5" title="Play aloud" onClick={playAll}>{playing ? <Square size={13} /> : <Play size={13} />}</button>}
                    {meeting.status === "running" && meeting.speakingId !== "jarvis" && <button className="btn btn-ghost h-8 px-3 text-[12.5px]" onClick={() => act("pause")}><Pause size={13} /> Pause</button>}
                    <button className="btn btn-primary h-8 px-3 text-[12.5px]" onClick={() => act("wrap")} disabled={meeting.speakingId === "jarvis"}><Gavel size={13} /> Wrap up</button>
                  </div>
                </div>
              </div>

              {/* messages */}
              <div ref={feed} className="flex-1 space-y-3 overflow-y-auto bg-canvas/60 px-4 py-5 sm:px-6">
                {meeting.turns.map((t, i) => {
                  const mine = t.speakerId === "founder";
                  const jarvis = t.speakerId === "jarvis";
                  const parent = t.replyTo ? meeting.turns.find((x) => x.id === t.replyTo) : null;
                  const grouped = i > 0 && meeting.turns[i - 1].speakerId === t.speakerId && !t.replyTo;
                  const emp = employees.find((e) => e.id === t.speakerId);
                  if (jarvis) {
                    return (
                      <div key={t.id} id={t.id} className="fade-in flex justify-center">
                        <div className="flex max-w-[85%] items-start gap-2 rounded-2xl border border-line bg-white px-3.5 py-2 text-[12.5px] text-ink-2 shadow-sm">
                          <ActorAvatar id="jarvis" employees={employees} size={18} />
                          <span><RichText text={t.text} employees={employees} /> {t.missionId && <Link href={`/missions/${t.missionId}`} className="font-semibold text-accent-ink hover:underline">Open task →</Link>}</span>
                        </div>
                      </div>
                    );
                  }
                  return (
                    <div key={t.id} id={t.id} className={`group fade-in flex gap-2.5 ${mine ? "flex-row-reverse" : ""} ${grouped ? "-mt-1.5" : ""}`}>
                      <div className="w-8 shrink-0">{!grouped && !mine && <ActorAvatar id={t.speakerId} employees={employees} size={32} />}</div>
                      <div className={`flex min-w-0 max-w-[78%] flex-col ${mine ? "items-end" : "items-start"}`}>
                        {!grouped && (
                          <div className={`mb-0.5 flex items-baseline gap-1.5 px-1 text-[11.5px] ${mine ? "flex-row-reverse" : ""}`}>
                            <span className="font-semibold text-ink">{mine ? "You" : emp?.name || "Former agent"}</span>
                            {!mine && <span className="text-faint">{emp?.role}</span>}
                            {!mine && <ModelChip model={t.model} />}
                            <span className="font-mono text-[10.5px] text-faint">#{i + 1} · {timeAgo(t.at, now)}</span>
                          </div>
                        )}
                        <div className={`relative rounded-2xl px-3.5 py-2.5 text-[14px] leading-relaxed ${mine ? "rounded-tr-md bg-ink text-white" : "rounded-tl-md bg-white text-ink shadow-sm"} ${meeting.waitingOn === t.speakerId && i === meeting.turns.length - 1 && meeting.status === "waiting" ? "ring-2 ring-accent" : ""}`}>
                          {parent && (
                            <button onClick={() => document.getElementById(parent.id)?.scrollIntoView({ behavior: "smooth", block: "center" })} className={`mb-1.5 block w-full rounded-lg border-l-[3px] px-2 py-1 text-left text-[12px] ${mine ? "border-white/50 bg-white/10 text-white/80" : "border-accent bg-canvas text-muted"}`}>
                              <span className="font-semibold">{actorName(parent.speakerId, employees)} · #{numberOf(parent.id)}</span>
                              <span className="line-clamp-1">{parent.text}</span>
                            </button>
                          )}
                          <span className="whitespace-pre-wrap"><RichText text={t.text} employees={employees} mine={mine} /></span>
                          {t.missionId && <Link href={`/missions/${t.missionId}`} className={`mt-1.5 flex items-center gap-1 text-[12px] font-semibold ${mine ? "text-white" : "text-accent-ink"} hover:underline`}><Zap size={12} /> Task started · open</Link>}
                        </div>
                        <button onClick={() => { setReplyTo(t); box.current?.focus(); }} className="mt-0.5 flex items-center gap-1 px-1 text-[11.5px] text-faint opacity-0 transition hover:text-ink group-hover:opacity-100">
                          <CornerUpLeft size={11} /> Reply
                        </button>
                      </div>
                    </div>
                  );
                })}
                {talking && (
                  <div className="flex items-center gap-2.5">
                    <ActorAvatar id={talking} employees={employees} size={32} />
                    <div className="flex items-center gap-2 rounded-2xl rounded-tl-md bg-white px-3.5 py-2.5 text-[12.5px] text-muted shadow-sm">
                      <span className="typing text-accent-ink"><span>•</span><span>•</span><span>•</span></span>
                      {actorName(talking, employees)} {talking === "jarvis" ? "is writing up the meeting" : "is typing"}
                    </div>
                  </div>
                )}
                {meeting.error && <div className="rounded-xl bg-bad-2 px-4 py-3 text-[13px] text-bad">{meeting.error}</div>}
              </div>

              {/* composer */}
              <div className="relative border-t border-line bg-white p-3">
                {asker && (
                  <div className="mb-2 flex items-center gap-2 rounded-xl bg-accent-2 px-3 py-2 text-[12.5px] text-accent-ink">
                    <Avatar name={asker.name} color={asker.color} size={20} />
                    <b>{asker.name}</b> is waiting for your answer. The team has paused.
                  </div>
                )}
                {!asker && meeting.status === "waiting" && !talking && (
                  <div className="mb-2 px-1 text-[12px] text-muted">Your turn. Reply, tag someone with @, or press <b>Wrap up</b> to get decisions and action items.</div>
                )}
                {talking && talking !== "jarvis" && (
                  <div className="mb-2 px-1 text-[12px] text-muted">Type any time. {actorName(talking, employees)} will stop and answer you.</div>
                )}
                {replyTo && (
                  <div className="mb-2 flex items-center gap-2 rounded-xl border-l-[3px] border-accent bg-canvas px-3 py-2 text-[12.5px]">
                    <CornerUpLeft size={13} className="shrink-0 text-accent-ink" />
                    <div className="min-w-0 flex-1"><b>Replying to {actorName(replyTo.speakerId, employees)}</b> <span className="text-muted">· {replyTo.text.slice(0, 90)}{replyTo.text.length > 90 ? "…" : ""}</span></div>
                    <button onClick={() => setReplyTo(null)} className="rounded p-0.5 hover:bg-line-2" aria-label="Cancel reply"><X size={14} /></button>
                  </div>
                )}
                {mentionOptions.length > 0 && (
                  <div className="absolute bottom-full left-3 mb-1 w-64 overflow-hidden rounded-xl border border-line bg-white shadow-lg">
                    {mentionOptions.map((o) => (
                      <button key={o.id} onMouseDown={(e) => { e.preventDefault(); insertMention(o.name); }} className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-canvas">
                        {o.id === "all" ? <span className="flex h-6 w-6 items-center justify-center rounded-md bg-ink text-white"><AtSign size={13} /></span> : <ActorAvatar id={o.id} employees={employees} size={24} />}
                        <div><div className="text-[13px] font-medium">{o.name}</div><div className="text-[11px] text-muted">{o.sub}</div></div>
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex items-end gap-2">
                  <button type="button" className="btn btn-ghost h-10 w-10 shrink-0 justify-center p-0" title="Tag someone" onClick={() => { setText((v) => `${v}${v && !v.endsWith(" ") ? " " : ""}@`); setMentionQ(""); box.current?.focus(); }}><AtSign size={16} /></button>
                  <textarea
                    ref={box}
                    rows={1}
                    className="input max-h-32 min-h-10 flex-1 resize-none py-2.5"
                    value={text}
                    onChange={(e) => onType(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        if (mentionOptions.length) insertMention(mentionOptions[0].name);
                        else void send();
                      }
                      if (e.key === "Escape") { setMentionQ(null); setReplyTo(null); }
                    }}
                    placeholder={asker ? `Answer ${asker.name}…` : "Message the team… (@ to tag)"}
                  />
                  <button className="btn btn-accent h-10 w-10 shrink-0 justify-center p-0" disabled={!text.trim() || sending} onClick={() => void send()} aria-label="Send">{sending ? <Spinner /> : <ArrowUp size={17} />}</button>
                </div>
              </div>
            </section>

            {(meeting.decisions.length > 0 || meeting.actionItems.length > 0) && (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <section className="panel p-5">
                  <div className="mb-2 flex items-center gap-2 text-[15px] font-semibold"><Gavel size={16} className="text-accent-ink" /> Decisions</div>
                  {meeting.summary && <p className="mb-3 text-[13.5px] text-muted">{meeting.summary}</p>}
                  <ul className="space-y-2">
                    {meeting.decisions.map((d, i) => <li key={i} className="flex gap-2 text-[13.5px] text-ink-2"><Check size={16} className="mt-0.5 shrink-0 text-good" />{d}</li>)}
                    {!meeting.decisions.length && <li className="text-[13px] text-faint">Press Wrap up to record decisions.</li>}
                  </ul>
                </section>
                <section className="panel p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-2 text-[15px] font-semibold"><ListChecks size={16} className="text-accent-ink" /> Action items</div>
                    {meeting.actionItems.some((a) => !a.missionId) && <button className="btn btn-primary h-8 px-3 text-[12.5px]" onClick={() => execute()}><Zap size={13} /> Do all</button>}
                  </div>
                  <div className="space-y-2">
                    {meeting.actionItems.map((a, i) => (
                      <div key={i} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5">
                        <ActorAvatar id={a.assigneeId} employees={employees} size={28} />
                        <div className="min-w-0 flex-1">
                          <div className="text-[13.5px] leading-snug">{a.text}</div>
                          <div className="text-[11.5px] text-faint">{actorName(a.assigneeId, employees)}</div>
                        </div>
                        {a.missionId ? <Link href={`/missions/${a.missionId}`} className="shrink-0 text-[12.5px] font-medium text-accent-ink hover:underline">View task</Link> : <button className="btn btn-ghost h-8 shrink-0 px-3 text-[12.5px]" onClick={() => execute(i)}>Assign</button>}
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
