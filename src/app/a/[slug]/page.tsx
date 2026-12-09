"use client";

import { use, useEffect, useRef, useState } from "react";
import { Bot, Mic, Phone, PhoneOff, Send, Volume2, VolumeX } from "lucide-react";
import { canListen, canSpeak, listenOnce, speak, stopSpeaking } from "@/components/voice";

interface Info { name: string; role: string; color: string; greeting: string; voice: boolean; enabled: boolean; company: string; tagline: string }
interface Msg { id: string; from: "customer" | "agent" | "human"; text: string; at: number }

export default function PublicAgentPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const [info, setInfo] = useState<Info | null>(null);
  const [err, setErr] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [convId, setConvId] = useState<string | null>(null);
  const [call, setCall] = useState(false);
  const [listening, setListening] = useState(false);
  const [mute, setMute] = useState(false);
  const [embed, setEmbed] = useState(false);
  const callRef = useRef(false);
  const stopRef = useRef<() => void>(() => {});
  const feed = useRef<HTMLDivElement>(null);
  const lastAt = useRef(0);

  useEffect(() => {
    setEmbed(new URLSearchParams(window.location.search).get("embed") === "1");
    fetch(`/api/public/agent/${slug}`).then(async (r) => {
      if (!r.ok) throw new Error("This assistant doesn't exist or was removed.");
      const i = (await r.json()) as Info;
      setInfo(i);
      document.title = `${i.name} · ${i.company}`;
      const saved = localStorage.getItem(`rox-conv-${slug}`);
      if (saved) setConvId(saved);
      setMsgs([{ id: "greet", from: "agent", text: i.greeting, at: Date.now() }]);
    }).catch((e) => setErr((e as Error).message));
  }, [slug]);

  useEffect(() => { feed.current?.scrollTo({ top: feed.current.scrollHeight, behavior: "smooth" }); }, [msgs, busy]);

  // Pick up replies from a human team member.
  useEffect(() => {
    if (!convId) return;
    const t = setInterval(async () => {
      const r = await fetch(`/api/public/conversation/${convId}?after=${lastAt.current}`).catch(() => null);
      if (!r?.ok) return;
      const j = (await r.json()) as { messages: Msg[] };
      const human = j.messages.filter((m) => m.from === "human");
      if (human.length) {
        lastAt.current = Math.max(lastAt.current, ...j.messages.map((m) => m.at));
        setMsgs((cur) => [...cur, ...human.filter((h) => !cur.some((c) => c.id === h.id))]);
      }
    }, 4000);
    return () => clearInterval(t);
  }, [convId]);

  useEffect(() => () => { callRef.current = false; stopSpeaking(); }, []);

  async function send(t: string, viaVoice = false) {
    const q = t.trim();
    if (!q || busy) return;
    setText("");
    setMsgs((m) => [...m, { id: `c${Date.now()}`, from: "customer", text: q, at: Date.now() }]);
    setBusy(true);
    try {
      const r = await fetch(`/api/public/agent/${slug}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId: convId, text: q, channel: viaVoice ? "voice" : embed ? "embed" : "web" }) });
      const j = (await r.json()) as { conversationId?: string; reply?: string | null; error?: string };
      if (!r.ok) throw new Error(j.error || "Something went wrong");
      if (j.conversationId) { setConvId(j.conversationId); localStorage.setItem(`rox-conv-${slug}`, j.conversationId); }
      lastAt.current = Date.now();
      if (j.reply) {
        setMsgs((m) => [...m, { id: `a${Date.now()}`, from: "agent", text: j.reply!, at: Date.now() }]);
        if ((viaVoice || callRef.current) && !mute) await speak(j.reply, slug);
      }
    } catch (e) {
      setMsgs((m) => [...m, { id: `e${Date.now()}`, from: "agent", text: (e as Error).message, at: Date.now() }]);
    } finally {
      setBusy(false);
      if (callRef.current) listenLoop();
    }
  }

  function listenLoop() {
    if (!callRef.current) return;
    setListening(true);
    stopRef.current = listenOnce((t) => { setListening(false); void send(t, true); }, (e) => {
      setListening(false);
      if (e && callRef.current && /catch|no-speech|Didn't/.test(e)) setTimeout(listenLoop, 300);
      else if (e && callRef.current) { endCall(); setMsgs((m) => [...m, { id: `v${Date.now()}`, from: "agent", text: e, at: Date.now() }]); }
    });
  }

  async function startCall() {
    callRef.current = true;
    setCall(true);
    if (!mute && info) await speak(msgs.length <= 1 ? info.greeting : "I'm listening.", slug);
    listenLoop();
  }

  function endCall() {
    callRef.current = false;
    setCall(false);
    setListening(false);
    stopRef.current();
    stopSpeaking();
  }

  if (err) return <div className="flex h-screen items-center justify-center p-6 text-center text-[14px] text-muted">{err}</div>;
  if (!info) return <div className="flex h-screen items-center justify-center text-muted">Loading…</div>;
  const color = info.color || "#f0541a";
  const voiceOk = info.voice && canListen();

  return (
    <div className={`flex h-[100dvh] justify-center ${embed ? "bg-white" : "bg-canvas paper-grain sm:p-6"}`}>
      <div className={`flex w-full flex-col overflow-hidden bg-white ${embed ? "" : "max-w-[520px] sm:rounded-3xl sm:border sm:border-line sm:shadow-2xl"}`}>
        <div className="flex items-center gap-3 px-4 py-3.5 text-white" style={{ background: `linear-gradient(135deg, ${color}, ${color}cc)` }}>
          <div className={`flex h-10 w-10 items-center justify-center rounded-2xl bg-white/20 ${busy || listening ? "agent-glow" : ""}`}><Bot size={20} /></div>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-[15px] font-semibold">{info.name} · {info.company}</div>
            <div className="truncate text-[12px] opacity-85">{call ? (listening ? "Listening…" : busy ? "Thinking…" : "On call") : `AI assistant · ${info.enabled ? "online now" : "offline"}`}</div>
          </div>
          {canSpeak() && <button onClick={() => { setMute((v) => !v); stopSpeaking(); }} className="rounded-lg p-2 hover:bg-white/15" aria-label={mute ? "Unmute" : "Mute"}>{mute ? <VolumeX size={17} /> : <Volume2 size={17} />}</button>}
          {voiceOk && (call
            ? <button onClick={endCall} className="flex items-center gap-1.5 rounded-full bg-red-500 px-3 py-1.5 text-[12.5px] font-semibold hover:bg-red-600"><PhoneOff size={14} /> End</button>
            : <button onClick={startCall} className="flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1.5 text-[12.5px] font-semibold hover:bg-white/30"><Phone size={14} /> Call</button>)}
        </div>

        {call && (
          <div className="flex flex-col items-center gap-2 border-b border-line bg-canvas py-5">
            <div className="flex h-20 w-20 items-center justify-center rounded-full text-white shadow-lg" style={{ background: color, boxShadow: listening ? `0 0 0 10px ${color}22, 0 0 0 20px ${color}11` : undefined, transition: "box-shadow .3s" }}>
              <Mic size={30} />
            </div>
            <div className="text-[13px] text-muted">{listening ? "Speak now…" : busy ? `${info.name} is thinking…` : "…"}</div>
          </div>
        )}

        <div ref={feed} className="flex-1 space-y-2.5 overflow-y-auto bg-[#fafbff] p-4">
          {msgs.map((m) => (
            <div key={m.id} className={`flex ${m.from === "customer" ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-[14px] leading-relaxed ${m.from === "customer" ? "text-white" : "bg-white text-ink shadow-sm"}`} style={m.from === "customer" ? { background: color } : undefined}>
                {m.from === "human" && <div className="mb-0.5 text-[11px] font-semibold text-good">Team member</div>}
                {m.text}
              </div>
            </div>
          ))}
          {busy && <div className="flex"><div className="flex gap-1 rounded-2xl bg-white px-4 py-3 shadow-sm">{[0, 1, 2].map((i) => <span key={i} className="h-2 w-2 animate-bounce rounded-full bg-faint" style={{ animationDelay: `${i * 120}ms` }} />)}</div></div>}
        </div>

        <form onSubmit={(e) => { e.preventDefault(); void send(text); }} className="flex items-center gap-2 border-t border-line p-3">
          {voiceOk && !call && (
            <button type="button" onClick={() => { setListening(true); listenOnce((t) => { setListening(false); void send(t, true); }, () => setListening(false)); }} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${listening ? "animate-pulse bg-bad text-white" : "bg-line-2 text-ink-2"}`} aria-label="Speak">
              <Mic size={18} />
            </button>
          )}
          <input className="input h-11 flex-1 text-[14px]" value={text} onChange={(e) => setText(e.target.value)} placeholder={info.enabled ? "Type your message…" : "Assistant is offline"} disabled={!info.enabled} />
          <button className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white disabled:opacity-50" style={{ background: color }} disabled={busy || !text.trim() || !info.enabled} aria-label="Send"><Send size={17} /></button>
        </form>
        <div className="pb-2 text-center text-[10.5px] text-faint">AI assistant · conversations may be reviewed by {info.company}</div>
      </div>
    </div>
  );
}
