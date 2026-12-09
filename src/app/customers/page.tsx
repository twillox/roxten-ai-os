"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Check, Copy, Download, Hand, MessageCircle, Phone, Plus, Send, Trash2, UserRound, Users } from "lucide-react";
import { useApp } from "@/components/StateProvider";
import { ActorAvatar, Empty, PageHeader, Spinner, actorName, timeAgo, useNow } from "@/components/ui";
import type { Contact, Conversation } from "@/lib/types";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
type Tab = "conversations" | "bookings" | "contacts";

export default function CustomersPage() {
  const { state } = useApp();
  const [tab, setTab] = useState<Tab>("conversations");
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t === "bookings" || t === "contacts") setTab(t);
  }, []);
  if (!state) return null;
  const external = state.employees.filter((e) => e.kind === "external");
  const unread = state.conversations.filter((c) => c.unread).length;
  const upcoming = state.appointments.filter((a) => a.status === "booked" && a.start > Date.now()).length;

  return (
    <div className="fade-in">
      <PageHeader title="Chats & bookings" kicker="Customers" subtitle="What your customer agents are handling." actions={<Link href="/hire?type=external" className="btn btn-primary"><Plus size={14} /> Customer-facing agent</Link>} />
      {external.length === 0 && (
        <div className="panel mb-5 flex flex-col gap-3 p-5 sm:flex-row sm:items-center">
          <div className="flex-1"><div className="text-[14px] font-semibold">No customer agent yet</div><div className="text-[13px] text-muted">Add one in a click. It gets its own link.</div></div>
          <Link href="/hire?type=external" className="btn btn-primary">Add one</Link>
        </div>
      )}
      <div data-tour="customers-tabs" className="mb-5 flex flex-wrap gap-2">
        <button className={`chip ${tab === "conversations" ? "chip-active" : ""}`} onClick={() => setTab("conversations")}><MessageCircle size={13} /> Conversations {unread > 0 && <span className="rounded-full bg-accent px-1.5 text-[10.5px] font-bold text-white">{unread}</span>}</button>
        <button className={`chip ${tab === "bookings" ? "chip-active" : ""}`} onClick={() => setTab("bookings")}><CalendarDays size={13} /> Bookings ({upcoming} upcoming)</button>
        <button className={`chip ${tab === "contacts" ? "chip-active" : ""}`} onClick={() => setTab("contacts")}><Users size={13} /> Contacts ({state.contacts.length})</button>
      </div>
      {tab === "conversations" && <Conversations />}
      {tab === "bookings" && <Bookings />}
      {tab === "contacts" && <Contacts />}
    </div>
  );
}

function Conversations() {
  const { state, api, toast } = useApp();
  const now = useNow(15000);
  const [sel, setSel] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const convs = state?.conversations || [];
  const conv = convs.find((c) => c.id === sel) || convs[0];
  useEffect(() => {
    if (conv?.unread) void api("/api/customers", { body: { action: "read", conversationId: conv.id } }).catch(() => undefined);
  }, [conv?.id, conv?.unread, api]);
  if (!state) return null;
  if (!convs.length) return <Empty title="No conversations yet" text="Share your agent's link. Chats show up here." />;

  async function act(body: Record<string, unknown>, msg: string) {
    setBusy(true);
    try { await api("/api/customers", { body }); toast(msg); setReply(""); } catch (e) { toast((e as Error).message, "err"); } finally { setBusy(false); }
  }
  const who = (c: Conversation) => c.customer.name || c.customer.email || c.customer.phone || "Visitor";

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
      <div data-tour="customers-list" className="panel max-h-[calc(100dvh-260px)] min-h-[300px] overflow-y-auto p-2">
        {convs.map((c) => (
          <button key={c.id} data-tour={c.unread || c.status === "handoff" ? "chat-attention" : undefined} onClick={() => setSel(c.id)} className={`flex w-full items-start gap-2.5 rounded-xl p-2.5 text-left ${conv?.id === c.id ? "bg-accent-2" : "hover:bg-line-2"}`}>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-line-2 text-muted">{c.channel === "voice" ? <Phone size={15} /> : <UserRound size={16} />}</div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className={`truncate text-[13px] ${c.unread ? "font-bold" : "font-medium"}`}>{who(c)}</span>
                {c.status === "handoff" && <span className="rounded bg-warn-2 px-1 text-[10px] font-semibold text-warn">YOU</span>}
                {c.status === "resolved" && <span className="rounded bg-good-2 px-1 text-[10px] font-semibold text-good">DONE</span>}
                <span className="ml-auto shrink-0 text-[11px] text-faint">{timeAgo(c.updatedAt, now)}</span>
              </div>
              <div className="truncate text-[12px] text-muted">{c.messages[c.messages.length - 1]?.text}</div>
              <div className="text-[11px] text-faint">{actorName(c.agentId, state.employees)} · {c.channel}</div>
            </div>
          </button>
        ))}
      </div>
      {conv && (
        <div className="panel flex h-[calc(100dvh-260px)] min-h-[400px] min-w-0 flex-col">
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
            <ActorAvatar id={conv.agentId} employees={state.employees} size={30} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[14px] font-semibold">{who(conv)}</div>
              <div className="truncate text-[12px] text-muted">{[conv.customer.email, conv.customer.phone].filter(Boolean).join(" · ") || "No contact details yet"} · via {conv.channel} · {conv.verified.some((v) => v.ok) ? "✅ verified" : "not verified"}</div>
            </div>
            {conv.status !== "handoff" && <button className="btn btn-ghost" disabled={busy} onClick={() => act({ action: "status", conversationId: conv.id, status: "handoff" }, "You took over — the AI will stay quiet")}><Hand size={14} /> Take over</button>}
            {conv.status === "handoff" && <button className="btn btn-ghost" disabled={busy} onClick={() => act({ action: "status", conversationId: conv.id, status: "open" }, "AI agent is back in charge")}>Give back to AI</button>}
            {conv.status !== "resolved" && <button className="btn btn-ghost" disabled={busy} onClick={() => act({ action: "status", conversationId: conv.id, status: "resolved" }, "Marked resolved")}><Check size={14} /> Resolve</button>}
          </div>
          <div className="flex-1 space-y-2 overflow-y-auto bg-canvas p-4">
            {conv.messages.map((m) => m.from === "system" ? (
              <div key={m.id} className="text-center text-[11.5px] text-muted">⚙️ {m.text}</div>
            ) : (
              <div key={m.id} className={`flex ${m.from === "customer" ? "justify-start" : "justify-end"}`}>
                <div className={`max-w-[80%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-[13px] ${m.from === "customer" ? "bg-white shadow-sm" : m.from === "human" ? "bg-good text-white" : "bg-ink text-white"}`}>
                  <div className="mb-0.5 text-[10.5px] font-semibold opacity-75">{m.from === "customer" ? who(conv) : m.from === "human" ? "You" : actorName(conv.agentId, state.employees)} · {timeAgo(m.at, now)}</div>
                  {m.text}
                </div>
              </div>
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); if (reply.trim()) void act({ action: "reply", conversationId: conv.id, text: reply }, "Sent to the customer"); }} className="flex gap-2 border-t border-line p-3">
            <input className="input flex-1" value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Reply as a human (this takes over from the AI)…" />
            <button className="btn btn-primary" disabled={busy || !reply.trim()}>{busy ? <Spinner /> : <Send size={14} />} Send</button>
          </form>
        </div>
      )}
    </div>
  );
}

function Bookings() {
  const { state, api, toast } = useApp();
  const [form, setForm] = useState({ name: "", email: "", phone: "", service: "", date: "", time: "10:00" });
  const [biz, setBiz] = useState(state?.business);
  const [cal, setCal] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { fetch("/api/calendar?info=1").then((r) => r.json()).then((j: { token: string }) => setCal(`${window.location.origin}/api/calendar?t=${j.token}`)).catch(() => undefined); }, []);
  useEffect(() => { if (state && !biz) setBiz(state.business); }, [state, biz]);
  if (!state || !biz) return null;
  const list = [...state.appointments].sort((a, b) => a.start - b.start);
  const upcoming = list.filter((a) => a.start > Date.now() - 3600_000 && a.status === "booked");
  const past = list.filter((a) => !upcoming.includes(a)).reverse().slice(0, 30);

  async function act(body: Record<string, unknown>, msg: string) {
    setBusy(true);
    try { await api("/api/customers", { body }); toast(msg); return true; } catch (e) { toast((e as Error).message, "err"); return false; } finally { setBusy(false); }
  }
  async function book() {
    const start = new Date(`${form.date}T${form.time}`).getTime();
    if (await act({ action: "book", name: form.name, email: form.email, phone: form.phone, service: form.service || "Appointment", start }, "Booked")) setForm({ ...form, name: "", email: "", phone: "" });
  }
  const fmt = (t: number) => new Date(t).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-4">
        <div className="panel p-4">
          <div className="mb-3 text-[14px] font-semibold">Upcoming ({upcoming.length})</div>
          {upcoming.length === 0 ? <div className="py-4 text-[13px] text-muted">No upcoming bookings. Your receptionist agent books them automatically.</div> : (
            <div className="divide-y divide-line">
              {upcoming.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center gap-3 py-2.5">
                  <div className="w-36 shrink-0 text-[13px] font-semibold text-accent-ink">{fmt(a.start)}</div>
                  <div className="min-w-0 flex-1"><div className="text-[13px] font-medium">{a.name} · {a.service}</div><div className="truncate text-[12px] text-muted">{[a.email, a.phone].filter(Boolean).join(" · ")} {a.agentId ? `· booked by ${actorName(a.agentId, state.employees)}` : "· added by you"} · ref {a.id.slice(-6).toUpperCase()}</div></div>
                  <button className="btn btn-ghost h-8" disabled={busy} onClick={() => act({ action: "appointment-status", id: a.id, status: "done" }, "Marked done")}><Check size={13} /> Done</button>
                  <button className="btn btn-ghost h-8" disabled={busy} onClick={() => confirm("Cancel this booking?") && act({ action: "appointment-status", id: a.id, status: "cancelled" }, "Cancelled")}>Cancel</button>
                </div>
              ))}
            </div>
          )}
        </div>
        {past.length > 0 && (
          <div className="panel p-4">
            <div className="mb-2 text-[14px] font-semibold">Past & cancelled</div>
            {past.map((a) => <div key={a.id} className="flex gap-3 py-1.5 text-[12.5px] text-muted"><span className="w-36 shrink-0">{fmt(a.start)}</span><span className="flex-1 truncate">{a.name} · {a.service}</span><span>{a.status}</span></div>)}
          </div>
        )}
      </div>
      <div className="space-y-4">
        <div className="panel p-4">
          <div className="mb-2 text-[14px] font-semibold">Add a booking</div>
          <div className="space-y-2">
            <input className="input" placeholder="Customer name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input className="input" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <input className="input" placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <input className="input" placeholder="Service" value={form.service} onChange={(e) => setForm({ ...form, service: e.target.value })} />
            <div className="flex gap-2"><input className="input" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /><input className="input" type="time" step={900} value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} /></div>
            <button className="btn btn-primary w-full justify-center" disabled={busy || !form.name || !form.date} onClick={book}>Book</button>
          </div>
        </div>
        <div className="panel p-4">
          <div className="mb-2 text-[14px] font-semibold">Opening hours</div>
          <div className="mb-2 flex flex-wrap gap-1">{DAYS.map((d, i) => <button key={d} className={`chip ${biz.days.includes(i) ? "chip-active" : ""}`} onClick={() => setBiz({ ...biz, days: biz.days.includes(i) ? biz.days.filter((x) => x !== i) : [...biz.days, i].sort() })}>{d}</button>)}</div>
          <div className="flex items-center gap-2 text-[12.5px]"><input className="input" type="time" value={biz.open} onChange={(e) => setBiz({ ...biz, open: e.target.value })} /> to <input className="input" type="time" value={biz.close} onChange={(e) => setBiz({ ...biz, close: e.target.value })} /></div>
          <label className="mt-2 block text-[12px] font-semibold text-muted">Slot length (minutes)<input className="input mt-1" type="number" value={biz.slotMin} onChange={(e) => setBiz({ ...biz, slotMin: Number(e.target.value) })} /></label>
          <button className="btn btn-ghost mt-2 w-full justify-center" disabled={busy} onClick={() => act({ action: "business", business: biz }, "Opening hours saved")}>Save hours</button>
        </div>
        {cal && (
          <div className="panel p-4">
            <div className="mb-1 text-[14px] font-semibold">Sync to your calendar</div>
            <div className="mb-2 text-[12px] text-muted">Add this link to Google, Outlook or Apple Calendar.</div>
            <div className="flex gap-2"><input className="input font-mono text-[11px]" readOnly value={cal} /><button className="btn btn-ghost" onClick={() => { void navigator.clipboard.writeText(cal); toast("Copied"); }}><Copy size={13} /></button></div>
          </div>
        )}
      </div>
    </div>
  );
}

function Contacts() {
  const { state, api, toast } = useApp();
  const now = useNow(60000);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [form, setForm] = useState({ name: "", email: "", phone: "" });
  const list = useMemo(() => (state?.contacts || []).filter((c) => (status === "all" || c.status === status) && `${c.name} ${c.email} ${c.phone}`.toLowerCase().includes(q.toLowerCase())), [state?.contacts, q, status]);
  if (!state) return null;

  async function act(body: Record<string, unknown>, msg: string) {
    try { await api("/api/customers", { body }); toast(msg); return true; } catch (e) { toast((e as Error).message, "err"); return false; }
  }
  function exportCsv() {
    const rows = [["name", "email", "phone", "status", "source", "notes"], ...list.map((c) => [c.name, c.email, c.phone, c.status, c.source, c.notes.replace(/\n/g, " ")])];
    const csv = rows.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "contacts.csv";
    a.click();
  }

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-end gap-2 p-4">
        <input className="input w-full sm:w-44" placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <input className="input w-full sm:w-56" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <input className="input w-full sm:w-44" placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        <button className="btn btn-primary" onClick={async () => { if (await act({ action: "contact-save", contact: { ...form, status: "subscribed" } }, "Contact added")) setForm({ name: "", email: "", phone: "" }); }}><Plus size={14} /> Add</button>
        <div className="flex-1" />
        <button className="btn btn-ghost" onClick={exportCsv}><Download size={14} /> Export CSV</button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input className="input w-full sm:w-64" placeholder="Search contacts…" value={q} onChange={(e) => setQ(e.target.value)} />
        {["all", "lead", "customer", "subscribed", "unsubscribed"].map((s) => <button key={s} className={`chip ${status === s ? "chip-active" : ""}`} onClick={() => setStatus(s)}>{s}</button>)}
      </div>
      {list.length === 0 ? <Empty title="No contacts" text="Contacts appear here as agents talk to customers." /> : (
        <div className="panel overflow-x-auto">
          <table className="w-full min-w-[640px] text-[13px]">
            <thead><tr className="border-b border-line text-left text-[11.5px] uppercase tracking-wide text-faint"><th className="p-3">Name</th><th className="p-3">Email</th><th className="p-3">Phone</th><th className="p-3">Status</th><th className="p-3">Source</th><th className="p-3">Added</th><th /></tr></thead>
            <tbody>
              {list.slice(0, 300).map((c) => (
                <tr key={c.id} className="border-b border-line last:border-0">
                  <td className="p-3 font-medium">{c.name || "—"}</td><td className="p-3">{c.email || "—"}</td><td className="p-3">{c.phone || "—"}</td>
                  <td className="p-3"><select className="rounded-md border border-line bg-white px-1.5 py-0.5 text-[12px]" value={c.status} onChange={(e) => void act({ action: "contact-save", contact: { id: c.id, status: e.target.value as Contact["status"] } }, "Updated")}>{["lead", "customer", "subscribed", "unsubscribed"].map((s) => <option key={s}>{s}</option>)}</select></td>
                  <td className="p-3 text-muted">{c.source}</td><td className="p-3 text-muted">{timeAgo(c.createdAt, now)}</td>
                  <td className="p-3"><button className="text-faint hover:text-bad" onClick={() => confirm("Delete contact?") && void act({ action: "contact-delete", id: c.id }, "Deleted")}><Trash2 size={14} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
