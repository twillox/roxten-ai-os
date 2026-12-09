"use client";

import Link from "next/link";
import { useState } from "react";
import { ExternalLink, Zap } from "lucide-react";
import { useApp } from "./StateProvider";
import { Spinner } from "./ui";

/** Shown while agents run on the slow shared model: one paste connects a free Groq key. */
export function ConnectAI() {
  const { state, api, toast } = useApp();
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  if (!state || state.provider.own) return null;

  async function connect() {
    setBusy(true);
    try {
      const r = await api<{ detail?: string }>("/api/settings", { body: { action: "ai-save", provider: "groq", apiKey: key, model: "openai/gpt-oss-120b" } });
      setKey("");
      toast(r.detail || "Connected", "ok");
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel overflow-hidden border-accent/30">
      <div className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-white"><Zap size={18} /></div>
          <div className="min-w-0">
            <div className="text-[14px] font-semibold">Make your agents 50× faster, free</div>
            <div className="text-[12.5px] text-muted">
              Paste a free Groq key to make every agent instant.{" "}
              <a href="https://console.groq.com/keys" target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-medium text-accent-ink hover:underline">Get a free key <ExternalLink size={11} /></a>
              {" · "}<Link href="/settings" className="text-accent-ink hover:underline">other providers</Link>
            </div>
          </div>
        </div>
        <div className="flex w-full gap-2 lg:w-[420px]">
          <input className="input w-full font-mono" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} onKeyDown={(e) => e.key === "Enter" && key.trim() && connect()} placeholder="gsk_…" />
          <button className="btn btn-primary shrink-0" disabled={busy || !key.trim()} onClick={connect}>{busy && <Spinner />} Connect</button>
        </div>
      </div>
    </section>
  );
}
