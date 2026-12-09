"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, RefreshCw, Sparkles, Store, Check } from "lucide-react";
import { useApp } from "@/components/StateProvider";
import { Spinner, Typing } from "@/components/ui";
import type { Blueprint } from "@/lib/types";

type Msg = { role: "user" | "assistant"; content: string };
type Stage = "welcome" | "interview" | "blueprint" | "creating";

export default function SetupPage() {
  const { api, toast, state } = useApp();
  const router = useRouter();
  const [stage, setStage] = useState<Stage>("welcome");
  const [founderName, setFounderName] = useState("");
  const [founderEmail, setFounderEmail] = useState("");
  const [motive, setMotive] = useState("I want to start a new company");
  const [history, setHistory] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [bp, setBp] = useState<Blueprint | null>(null);
  const [genBusy, setGenBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state?.company && stage !== "creating") router.replace("/");
  }, [state, stage, router]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [history, thinking]);

  async function startInterview() {
    setStage("interview");
    setThinking(true);
    try {
      const r = await api<{ done: boolean; question: string }>("/api/setup", { body: { action: "question", history: [] } });
      setHistory([{ role: "assistant", content: r.question }]);
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setThinking(false);
    }
  }

  async function answer() {
    const t = input.trim();
    if (!t || thinking) return;
    const h: Msg[] = [...history, { role: "user", content: t }];
    setHistory(h);
    setInput("");
    setThinking(true);
    try {
      const r = await api<{ done: boolean; question: string }>("/api/setup", { body: { action: "question", history: h } });
      setHistory([...h, { role: "assistant", content: r.question }]);
      if (r.done) await makeBlueprint(h);
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setThinking(false);
    }
  }

  async function makeBlueprint(h: Msg[] = history) {
    setGenBusy(true);
    try {
      const fullHistory: Msg[] = [{ role: "user", content: `Context: ${motive}. Founder name: ${founderName || "unknown"}.` }, ...h];
      const b = await api<Blueprint>("/api/setup", { body: { action: "blueprint", history: fullHistory } });
      setBp(b);
      setStage("blueprint");
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setGenBusy(false);
    }
  }

  async function create() {
    if (!bp) return;
    setStage("creating");
    try {
      await api("/api/setup", { body: { action: "create", blueprint: bp, founderName, founderEmail, stage: motive } });
      toast("Your company is ready. Meet your AI workforce.");
      router.replace("/");
    } catch (e) {
      toast((e as Error).message, "err");
      setStage("blueprint");
    }
  }

  async function sample() {
    setStage("creating");
    try {
      await api("/api/setup", { body: { action: "sample", founderName, founderEmail } });
      toast("Sample company loaded. Meet your AI workforce.");
      router.replace("/");
    } catch (e) {
      toast((e as Error).message, "err");
      setStage("welcome");
    }
  }

  const set = <K extends keyof Blueprint>(k: K, v: Blueprint[K]) => setBp((b) => (b ? { ...b, [k]: v } : b));

  return (
    <div className="min-h-screen bg-canvas">
      <div className="flex h-14 items-center gap-2.5 border-b border-line bg-white px-8">
        <div className="flex h-7 w-7 items-center justify-center rounded-md bg-ink text-[13px] font-bold text-white">R</div>
        <div className="text-[13.5px] font-semibold tracking-tight">ROXTEN <span className="font-normal text-faint">AI Workforce OS</span></div>
        <div className="ml-auto hidden items-center gap-2 text-[12px] text-muted md:flex">
          {(["welcome", "interview", "blueprint", "creating"] as Stage[]).map((s, i) => (
            <span key={s} className={`flex items-center gap-1.5 ${stage === s ? "font-semibold text-ink" : ""}`}>
              <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10.5px] ${stage === s ? "bg-ink text-white" : "bg-line text-muted"}`}>{i + 1}</span>
              {["Welcome", "Chat", "Your plan", "Launch"][i]}
              {i < 3 && <span className="mx-1 text-line">—</span>}
            </span>
          ))}
        </div>
      </div>

      {stage === "welcome" && (
        <div className="mx-auto max-w-[620px] px-6 py-16 fade-in">
          <div className="kicker">Create your AI company</div>
          <h1 className="mt-2 text-[28px] font-bold leading-tight tracking-tight sm:text-[38px]">Hire an entire team of AI employees in minutes.</h1>
          <p className="mt-3 text-[15px] text-muted">Answer a few questions. We set up your AI team.</p>
          <div className="panel mt-8 space-y-4 p-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="label">Your name</label>
                <input className="input" value={founderName} onChange={(e) => setFounderName(e.target.value)} placeholder="e.g. Alex" />
              </div>
              <div>
                <label className="label">Your email <span className="font-normal text-faint">(test email recipient)</span></label>
                <input className="input" type="email" value={founderEmail} onChange={(e) => setFounderEmail(e.target.value)} placeholder="you@example.com" />
              </div>
            </div>
            <div>
              <label className="label">What brings you to Roxten?</label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {["I want to start a new company", "I already run a business", "I want to manage an existing startup", "I want to experiment with an AI-powered business"].map((m) => (
                  <button key={m} onClick={() => setMotive(m)} className={`rounded-lg border px-3 py-2.5 text-left text-[13px] transition-colors ${motive === m ? "border-ink bg-ink text-white" : "border-line bg-white text-ink-2 hover:bg-line-2"}`}>{m}</button>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-2 pt-2 sm:flex-row">
              <button className="btn btn-primary h-10 flex-1 justify-center" onClick={startInterview}>
                <Sparkles size={15} /> Start with my AI Co-Founder
              </button>
              <button className="btn btn-ghost h-10" onClick={sample} title="Loads a ready-made vegan bakery company with documents">
                <Store size={15} /> Load sample company
              </button>
            </div>
          </div>
        </div>
      )}

      {stage === "interview" && (
        <div className="mx-auto flex h-[calc(100vh-56px)] max-w-[720px] flex-col px-6 py-6">
          <div ref={scroller} className="flex-1 space-y-4 overflow-y-auto pb-4">
            {history.map((m, i) => (
              <div key={i} className={`fade-in flex gap-3 ${m.role === "user" ? "justify-end" : ""}`}>
                {m.role === "assistant" && <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-white"><Sparkles size={14} /></div>}
                <div className={`max-w-[80%] rounded-xl px-4 py-3 text-[14px] leading-relaxed ${m.role === "user" ? "bg-ink text-white" : "panel"}`}>{m.content}</div>
              </div>
            ))}
            {(thinking || genBusy) && (
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-ink text-white"><Sparkles size={14} /></div>
                <div className="panel flex items-center gap-2 px-4 py-3 text-[13px] text-muted">{genBusy ? <><Spinner /> Analysing your business and writing the blueprint…</> : <Typing />}</div>
              </div>
            )}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); void answer(); }} className="panel flex items-center gap-2 p-2">
            <input autoFocus className="h-10 flex-1 px-3 text-[14px] outline-none" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Type your answer…" disabled={thinking || genBusy} />
            {history.filter((h) => h.role === "user").length >= 2 && (
              <button type="button" className="btn btn-ghost" onClick={() => makeBlueprint()} disabled={thinking || genBusy}>Skip to blueprint</button>
            )}
            <button className="btn btn-primary" disabled={!input.trim() || thinking || genBusy}>Send <ArrowRight size={14} /></button>
          </form>
        </div>
      )}

      {stage === "blueprint" && bp && (
        <div className="mx-auto max-w-[980px] px-6 py-8 fade-in">
          <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="min-w-0">
              <div className="kicker">Your business plan: check it and edit anything</div>
              <input className="mt-1 w-full bg-transparent text-[28px] font-semibold tracking-tight outline-none" value={bp.companyName} onChange={(e) => set("companyName", e.target.value)} />
              <input className="w-full bg-transparent text-[14px] text-muted outline-none" value={bp.industry} onChange={(e) => set("industry", e.target.value)} />
            </div>
            <div className="flex gap-2">
              <button className="btn btn-ghost" onClick={() => makeBlueprint()} disabled={genBusy}>{genBusy ? <Spinner /> : <RefreshCw size={14} />} Regenerate</button>
              <button className="btn btn-primary" onClick={create}><Check size={15} /> Approve & create company</button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {([
              ["overview", "Business overview"], ["targetAudience", "Target audience"], ["valueProposition", "Value proposition"], ["revenueModel", "Revenue model"],
              ["competitors", "Competitor analysis"], ["strengths", "Strengths"], ["weaknesses", "Weaknesses"], ["opportunities", "Opportunities"], ["threats", "Threats"],
            ] as [keyof Blueprint, string][]).map(([k, label]) => (
              <div key={k} className="panel p-4">
                <label className="label">{label}</label>
                <textarea className="input min-h-[76px] text-[13px]" value={bp[k] as string} onChange={(e) => set(k, e.target.value as never)} />
              </div>
            ))}
            {([["goals", "Goals"], ["kpis", "KPIs"], ["risks", "Risks"]] as [keyof Blueprint, string][]).map(([k, label]) => (
              <div key={k} className="panel p-4">
                <label className="label">{label} <span className="font-normal text-faint">(one per line)</span></label>
                <textarea className="input min-h-[96px] text-[13px]" value={(bp[k] as string[]).join("\n")} onChange={(e) => set(k, e.target.value.split("\n") as never)} onBlur={(e) => set(k, e.target.value.split("\n").map((x) => x.trim()).filter(Boolean) as never)} />
              </div>
            ))}
          </div>
          <div className="panel mt-4 p-5">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <div className="text-[15px] font-semibold">Your first AI teammates</div>
                <div className="text-[12.5px] text-muted">These will be hired automatically when you approve.</div>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {bp.team.map((t, i) => (
                <div key={i} className="rounded-lg border border-line p-3">
                  <input className="w-full text-[13.5px] font-semibold outline-none" value={t.role} onChange={(e) => set("team", bp.team.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)))} />
                  <div className="text-[12px] text-accent-ink">{t.department}</div>
                  <div className="mt-1 text-[12px] text-muted">{t.reason}</div>
                  <button className="mt-2 text-[12px] text-bad hover:underline" onClick={() => set("team", bp.team.filter((_, j) => j !== i))} disabled={bp.team.length <= 1}>Remove</button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {stage === "creating" && (
        <div className="flex h-[calc(100vh-56px)] flex-col items-center justify-center gap-3 fade-in">
          <Spinner size={26} />
          <div className="text-[16px] font-semibold">Building your company…</div>
          <div className="text-[13px] text-muted">Creating departments, hiring AI employees, setting up your company files.</div>
        </div>
      )}
    </div>
  );
}
