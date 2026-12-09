"use client";

import { useState } from "react";

export default function LoginPage() {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw }) });
    if (r.ok) window.location.href = new URLSearchParams(window.location.search).get("next") || "/";
    else { setErr("Wrong password"); setBusy(false); }
  }
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-6">
      <form onSubmit={submit} className="panel w-full max-w-sm p-6">
        <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-accent text-[17px] font-bold text-white">R</div>
        <h1 className="text-[20px] font-bold">Roxten AI-OS</h1>
        <p className="mb-4 text-[13px] text-muted">Founder login</p>
        <input className="input" type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Password" />
        {err && <div className="mt-2 text-[12.5px] text-bad">{err}</div>}
        <button className="btn btn-primary mt-3 w-full justify-center" disabled={busy || !pw}>Sign in</button>
      </form>
    </div>
  );
}
