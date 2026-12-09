"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Home, ListChecks, Inbox, UserPlus, Network, FolderOpen, BarChart3, History, Settings, CornerDownLeft, X, Menu,
  PanelLeftClose, PanelLeftOpen, Bell, Bot, Presentation, Mic, MicOff, Globe, Repeat, MessagesSquare, Mail, Megaphone, Plug, ChevronDown, Plus, Sparkles,
} from "lucide-react";
import { useApp } from "./StateProvider";
import { JarvisMark, Spinner } from "./ui";
import { canListen, listenOnce, speak } from "./voice";
import { JarvisDock } from "./JarvisDock";
import { TourLayer } from "./Tour";
import { Welcome } from "./Welcome";
import { NavProgress } from "./NavProgress";

type Badge = "approvals" | "customers" | "email";
type NavItem = { href: string; label: string; hint: string; icon: typeof Home; badge?: Badge };

/** Navigation in plain words, ordered by how often a founder needs it. */
const NAV: { group: string; items: NavItem[] }[] = [
  { group: "", items: [
    { href: "/", label: "Home", hint: "Start here", icon: Home },
    { href: "/missions", label: "Tasks", hint: "Work your AI team is doing", icon: ListChecks },
    { href: "/approvals", label: "Needs your OK", hint: "Things waiting for your approval", icon: Inbox, badge: "approvals" },
  ] },
  { group: "AI team", items: [
    { href: "/employees", label: "Agents", hint: "Everyone on your AI team", icon: Bot },
    { href: "/boardroom", label: "Team meetings", hint: "Let agents discuss a decision", icon: Presentation },
    { href: "/org", label: "Org chart", hint: "Who reports to whom", icon: Network },
    { href: "/hire", label: "Add an agent", hint: "Hire a new AI agent", icon: UserPlus },
  ] },
  { group: "Customers", items: [
    { href: "/customers", label: "Chats & bookings", hint: "Customer conversations, appointments, contacts", icon: MessagesSquare, badge: "customers" },
    { href: "/email", label: "Email", hint: "Your inbox, sorted and answered", icon: Mail, badge: "email" },
    { href: "/marketing", label: "Marketing", hint: "Posts, campaigns, ads, SEO", icon: Megaphone },
  ] },
  { group: "Build", items: [
    { href: "/studio", label: "Website builder", hint: "Agents design a website for you", icon: Globe },
    { href: "/automations", label: "Autopilot", hint: "Jobs that repeat on a schedule", icon: Repeat },
    { href: "/integrations", label: "Connect apps", hint: "Email, store, Telegram, Slack…", icon: Plug },
  ] },
];

/** Less-used pages, tucked under "More" so the sidebar always fits the screen. */
const MORE: NavItem[] = [
  { href: "/knowledge", label: "Company files", hint: "What your agents know", icon: FolderOpen },
  { href: "/analytics", label: "Insights", hint: "Results and costs", icon: BarChart3 },
  { href: "/timeline", label: "Activity log", hint: "Everything that happened", icon: History },
];

const SUGGESTIONS = [
  "Write this week's sales report",
  "Make a 2-week Instagram post plan",
  "Add a receptionist that books appointments",
  "What is my team working on right now?",
];

const PUBLIC = (p: string) => p === "/setup" || p === "/login" || p.startsWith("/a/");

export function Shell({ children }: { children: ReactNode }) {
  const { state } = useApp();
  const path = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);

  useEffect(() => {
    if (state && !state.company && !PUBLIC(path)) router.replace("/setup");
  }, [state, path, router]);
  useEffect(() => setCollapsed(localStorage.getItem("rox-collapsed") === "1"), []);
  useEffect(() => setDrawer(false), [path]);

  if (PUBLIC(path)) return <>{children}</>;
  if (!state || !state.company) {
    return <div className="flex h-screen items-center justify-center"><JarvisMark size={44} active /></div>;
  }

  const toggle = () => setCollapsed((c) => { localStorage.setItem("rox-collapsed", c ? "0" : "1"); return !c; });

  return (
    <div className="flex h-[100dvh] overflow-hidden">
      <aside className={`hidden h-full shrink-0 overflow-hidden border-r border-white/[0.07] bg-black transition-[width] duration-200 lg:flex ${collapsed ? "w-[72px]" : "w-[256px]"}`}>
        <Sidebar collapsed={collapsed} onToggle={toggle} />
      </aside>

      {drawer && (
        <div className="fixed inset-0 z-[60] lg:hidden">
          <div className="fade-in absolute inset-0 bg-black/40" onClick={() => setDrawer(false)} />
          <aside className="slide-in absolute inset-y-0 left-0 flex w-[284px] bg-black shadow-2xl">
            <Sidebar collapsed={false} onClose={() => setDrawer(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="relative z-40 flex h-[68px] shrink-0 items-center gap-3 border-b border-line bg-canvas/85 px-4 backdrop-blur sm:px-6 lg:px-10">
          <button className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-panel text-ink lg:hidden" onClick={() => setDrawer(true)} aria-label="Open menu">
            <Menu size={18} />
          </button>
          <CommandBar />
          <TopRight />
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
          <div className="mx-auto max-w-[1240px] px-4 pb-16 pt-6 sm:px-6 lg:px-10 lg:pt-8">{children}</div>
        </main>
      </div>
      <JarvisDock />
      <TourLayer />
      <NavProgress />
      <Welcome />
    </div>
  );
}

function Sidebar({ collapsed, onToggle, onClose }: { collapsed: boolean; onToggle?: () => void; onClose?: () => void }) {
  const { state } = useApp();
  const path = usePathname();
  const moreActive = MORE.some((m) => path.startsWith(m.href));
  const [more, setMore] = useState(moreActive);
  useEffect(() => { if (moreActive) setMore(true); }, [moreActive]);
  if (!state?.company) return null;
  const counts: Record<Badge, number> = {
    approvals: state.approvals.filter((a) => a.status === "pending").length,
    customers: state.conversations.filter((c) => c.unread).length,
    email: state.inbox.filter((e) => e.analysis?.needsReply && e.status === "new").length,
  };
  const agents = state.employees.length;

  const item = (it: NavItem) => {
    const active = it.href === "/" ? path === "/" : path.startsWith(it.href);
    const Icon = it.icon;
    const n = it.badge ? counts[it.badge] : 0;
    return (
      <Link
        key={it.href}
        href={it.href}
        title={collapsed ? `${it.label} · ${it.hint}` : it.hint}
        className={`group relative flex h-[34px] shrink-0 items-center rounded-lg text-[13.5px] transition-colors ${collapsed ? "mx-auto w-[40px] justify-center" : "gap-3 px-2.5"} ${active ? "bg-white/[0.08] font-medium text-white" : "text-[#9a9a9a] hover:bg-white/[0.04] hover:text-white"}`}
      >
        {active && <span className={`absolute top-2 bottom-2 w-[3px] rounded-full bg-accent ${collapsed ? "-left-[14px]" : "-left-3"}`} />}
        <Icon size={17} strokeWidth={active ? 2.2 : 1.8} className={`shrink-0 ${active ? "text-accent" : "text-[#7a7a7a] group-hover:text-white"}`} />
        {!collapsed && <span className="flex-1 truncate">{it.label}</span>}
        {n > 0 && (
          collapsed
            ? <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-accent ring-2 ring-black" />
            : <span className="min-w-[20px] rounded-md bg-accent/15 px-1.5 text-center text-[11px] font-semibold leading-[18px] text-[#ff8a5c]">{n}</span>
        )}
      </Link>
    );
  };
  const founder = state.company.founderName || "You";
  const p = state.provider;

  const label = (text: string) => collapsed
    ? <div className="mx-auto my-3 h-px w-6 bg-white/[0.08]" />
    : <div className="mb-1.5 mt-6 px-2.5 text-[11px] font-medium text-[#5c5c5c]">{text}</div>;

  return (
    <div className="flex h-full w-full flex-col">
      {/* Brand */}
      <div className={`flex h-[68px] shrink-0 items-center ${collapsed ? "justify-center" : "gap-3 pl-5 pr-3"}`}>
        {collapsed && onToggle
          ? <button onClick={onToggle} title="Open sidebar" aria-label="Open sidebar" className="group relative"><Logo /><span className="absolute inset-0 flex items-center justify-center rounded-[10px] bg-black/80 text-white opacity-0 transition group-hover:opacity-100"><PanelLeftOpen size={16} /></span></button>
          : <Logo />}
        {!collapsed && (
          <div className="min-w-0 flex-1 leading-tight">
            <div className="font-display text-[16px] font-bold tracking-tight text-white">roxten</div>
            <div className="truncate text-[11.5px] text-[#6b6b6b]">{state.company.name}</div>
          </div>
        )}
        {onClose && <button onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6b6b6b] hover:bg-white/[0.06] hover:text-white" aria-label="Close menu"><X size={17} /></button>}
        {onToggle && !collapsed && (
          <button onClick={onToggle} title="Close sidebar" aria-label="Close sidebar" className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5c5c5c] hover:bg-white/[0.06] hover:text-white">
            <PanelLeftClose size={16} />
          </button>
        )}
      </div>

      {/* Main action */}
      <div className={`shrink-0 pb-2 pt-1 ${collapsed ? "px-4" : "px-4"}`}>
        <button
          onClick={() => window.dispatchEvent(new Event("rox-new-task"))}
          title="Give your team a job"
          className={`flex h-[38px] w-full items-center justify-center gap-2 rounded-lg bg-white text-[13.5px] font-semibold text-black transition hover:bg-[#e8e8e8] ${collapsed ? "px-0" : ""}`}
        >
          <Plus size={16} strokeWidth={2.5} />
          {!collapsed && "New task"}
        </button>
      </div>

      <nav className="no-scrollbar min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-4 pt-2">
        {NAV.map((g, gi) => (
          <div key={gi}>
            {g.group && label(g.group)}
            <div className="flex flex-col gap-0.5">{g.items.map(item)}</div>
          </div>
        ))}
        {collapsed ? label("") : (
          <button onClick={() => setMore((m) => !m)} className="mb-1.5 mt-6 flex w-full items-center gap-1 px-2.5 text-[11px] font-medium text-[#5c5c5c] hover:text-[#9a9a9a]">
            More <ChevronDown size={12} className={`transition-transform ${more ? "" : "-rotate-90"}`} />
          </button>
        )}
        {(more || collapsed) && <div className="flex flex-col gap-0.5">{MORE.map(item)}</div>}
      </nav>

      {/* Footer: AI status + profile */}
      <div className="shrink-0 border-t border-white/[0.07] p-3">
        {!collapsed && (
          <Link href="/settings" className="mb-2 flex items-center gap-2.5 rounded-lg bg-white/[0.04] px-3 py-2.5 ring-1 ring-white/[0.06] transition hover:bg-white/[0.07]">
            <Sparkles size={15} className="shrink-0 text-accent" />
            <div className="min-w-0 flex-1 leading-tight">
              <div className="text-[12.5px] font-medium text-white">{agents} agent{agents === 1 ? "" : "s"} working</div>
              <div className="truncate text-[11px] text-[#6b6b6b]">{p.own ? `${p.poolSize > 1 ? `${p.poolSize} AI models` : "Fast AI"} connected` : "Free AI model"}</div>
            </div>
            <span className="relative flex h-2 w-2 shrink-0"><span className="absolute inset-0 animate-ping rounded-full bg-[#3ddc84] opacity-60" /><span className="relative h-2 w-2 rounded-full bg-[#3ddc84]" /></span>
          </Link>
        )}
        <div className={`flex items-center gap-2.5 ${collapsed ? "flex-col" : "px-1"}`}>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1f1f1f] text-[13px] font-semibold text-white ring-1 ring-white/10" title={founder}>
            {founder.charAt(0).toUpperCase()}
          </span>
          {!collapsed && (
            <div className="min-w-0 flex-1 leading-tight">
              <div className="truncate text-[13px] font-medium text-white">{founder.split(" ")[0]}</div>
              <div className="truncate text-[11px] text-[#6b6b6b]">{founder.toLowerCase() === "founder" ? "Your account" : "Founder"}</div>
            </div>
          )}
          <Link href="/settings" title="Settings" aria-label="Settings" className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition ${path.startsWith("/settings") ? "bg-white/[0.1] text-white" : "text-[#6b6b6b] hover:bg-white/[0.06] hover:text-white"}`}>
            <Settings size={16} />
          </Link>
        </div>
      </div>
    </div>
  );
}

function Logo() {
  return (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-accent">
      <span className="font-display text-[19px] font-extrabold leading-none text-white">r</span>
    </div>
  );
}

function TopRight() {
  const { state } = useApp();
  if (!state?.company) return null;
  const pending = state.approvals.filter((a) => a.status === "pending").length;
  const name = state.company.founderName || "You";
  return (
    <div className="ml-auto flex items-center gap-2">
      <Link href="/approvals" className="relative flex h-10 w-10 items-center justify-center rounded-full border border-line bg-panel text-ink-2 hover:border-ink" title="Needs your OK">
        <Bell size={17} />
        {pending > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold text-white">{pending}</span>}
      </Link>
      <div className="hidden h-10 items-center gap-2 rounded-full border border-line bg-panel py-1 pl-1 pr-3.5 sm:flex lg:hidden" title={name}>
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-ink text-[13px] font-semibold text-panel">{name.charAt(0).toUpperCase()}</span>
        <span className="max-w-[120px] truncate text-[13px] font-medium">{name.split(" ")[0]}</span>
      </div>
    </div>
  );
}

function CommandBar() {
  const { api, toast } = useApp();
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [micOk, setMicOk] = useState(false);
  const stopRef = useRef<(() => void) | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);

  useEffect(() => setMicOk(canListen()), []);

  function toggleMic() {
    if (listening) { stopRef.current?.(); return; }
    setListening(true);
    stopRef.current = listenOnce(
      (t) => { setText(t); void run(t, true); },
      (err) => { setListening(false); stopRef.current = null; if (err) toast(err, "err"); },
    );
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); ref.current?.focus(); }
      if (e.key === "Escape") { setAnswer(null); ref.current?.blur(); }
    };
    const onNew = () => ref.current?.focus();
    window.addEventListener("keydown", onKey);
    window.addEventListener("rox-new-task", onNew);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("rox-new-task", onNew); };
  }, []);

  async function run(cmd: string, viaVoice = false) {
    const t = cmd.trim();
    if (!t || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setAnswer(null);
    try {
      const r = await api<{ type: string; missionId?: string; employeeIds?: string[]; text: string }>("/api/command", { body: { text: t } });
      setText("");
      ref.current?.blur();
      if (r.type === "mission" && r.missionId) { window.dispatchEvent(new CustomEvent("rox-mission-started", { detail: r.missionId })); toast("On it. Picking the right agent…", "info"); router.push(`/missions/${r.missionId}`); }
      else if (r.type === "hire" && r.employeeIds?.length) { toast(r.text); router.push(r.employeeIds.length === 1 ? `/employees/${r.employeeIds[0]}` : "/employees"); }
      else setAnswer(r.text);
      if (viaVoice && r.type !== "mission") void speak(r.text); // missions: JARVIS names the agent once planned
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="relative min-w-0 flex-1 lg:max-w-[640px]">
      <form onSubmit={(e) => { e.preventDefault(); void run(text); }}
        className={`flex h-11 items-center gap-2.5 rounded-full border pl-1.5 pr-2 transition-all ${focus ? "border-ink bg-white shadow-[0_0_0_4px_rgba(25,23,18,0.06)]" : "border-line bg-panel"}`}>
        <JarvisMark size={32} active={busy} />
        <input ref={ref} value={text} onChange={(e) => setText(e.target.value)} onFocus={() => setFocus(true)} onBlur={() => setTimeout(() => setFocus(false), 150)} disabled={busy}
          placeholder={listening ? "Listening… speak now" : "Ask JARVIS or give your team a job…"}
          className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-faint" />
        {micOk && !busy && (
          <button type="button" onClick={toggleMic} title={listening ? "Stop listening" : "Speak"}
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition ${listening ? "pulse bg-accent text-white" : "text-muted hover:bg-line-2 hover:text-ink"}`}>
            {listening ? <MicOff size={15} /> : <Mic size={15} />}
          </button>
        )}
        {busy ? <span className="flex shrink-0 items-center gap-1.5 pr-2 text-[12.5px] text-muted"><Spinner /> <span className="hidden sm:inline">Working…</span></span>
          : text ? <button className="flex h-8 shrink-0 items-center gap-1 rounded-full bg-ink px-3 text-[12px] font-semibold text-panel"><CornerDownLeft size={12} /> Go</button>
          : <kbd className="hidden shrink-0 rounded-full border border-line px-2 py-0.5 font-mono text-[10.5px] text-faint sm:block">Ctrl K</kbd>}
      </form>
      {focus && !text && !busy && (
        <div className="fade-in absolute left-0 right-0 top-[54px] z-50 rounded-3xl border border-line bg-panel p-2 shadow-2xl">
          <div className="kicker px-3 py-2">Try saying</div>
          {SUGGESTIONS.map((s) => (
            <button key={s} onMouseDown={(e) => { e.preventDefault(); void run(s); }} className="flex w-full items-center gap-2.5 rounded-2xl px-3 py-2.5 text-left text-[14px] text-ink-2 hover:bg-line-2 hover:text-ink">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" /> {s}
            </button>
          ))}
        </div>
      )}
      {answer && (
        <div className="fade-in absolute left-0 right-0 top-[54px] z-50 rounded-3xl border border-line bg-panel p-4 shadow-2xl">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="flex items-center gap-2 text-[12.5px] font-semibold"><JarvisMark size={20} /> JARVIS</span>
            <button onClick={() => setAnswer(null)} className="text-faint hover:text-ink"><X size={15} /></button>
          </div>
          <p className="text-[14.5px] leading-relaxed text-ink-2">{answer}</p>
        </div>
      )}
    </div>
  );
}
