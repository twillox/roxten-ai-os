"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Bot, Inbox as InboxIcon, ShieldCheck } from "lucide-react";
import type { Employee, EmployeeStatus, MissionStatus, TaskStatus } from "@/lib/types";

export function initials(name: string) {
  return name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
}

/** AI agent avatar: a flat robot tile in the agent's colour (never a human face). */
export function Avatar({ name, color, size = 32, status }: { name: string; color: string; size?: number; status?: EmployeeStatus }) {
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} title={`${name} · AI agent`}>
      <div
        className={`flex h-full w-full items-center justify-center text-white ${status === "working" ? "agent-glow" : ""}`}
        style={{ background: color, borderRadius: size * 0.32, boxShadow: `inset 0 -${Math.max(2, size * 0.06)}px 0 rgba(0,0,0,0.18)` }}
      >
        <Bot size={Math.round(size * 0.54)} strokeWidth={2.1} />
      </div>
      {status && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 rounded-full border-2 border-panel ${statusColor(status)} ${status === "working" ? "pulse" : ""}`}
          style={{ width: Math.max(10, size * 0.3), height: Math.max(10, size * 0.3) }}
        />
      )}
    </div>
  );
}

export function SystemAvatar({ id, size = 28 }: { id: string; size?: number }) {
  if (id === "founder") {
    return (
      <div className="flex shrink-0 items-center justify-center rounded-full bg-ink font-semibold text-panel" style={{ width: size, height: size, fontSize: size * 0.32 }}>You</div>
    );
  }
  if (id === "jarvis") return <JarvisMark size={size} />;
  const Icon = id === "reviewer" ? ShieldCheck : Bot;
  return (
    <div className="flex shrink-0 items-center justify-center text-white" style={{ width: size, height: size, background: id === "reviewer" ? "#5b6b5f" : "#a29c90", borderRadius: size * 0.32 }}>
      <Icon size={Math.round(size * 0.52)} />
    </div>
  );
}

/** JARVIS mark: ink disc with a tangerine core. */
export function JarvisMark({ size = 28, active = false }: { size?: number; active?: boolean }) {
  return (
    <div className={`relative flex shrink-0 items-center justify-center rounded-full bg-ink ${active ? "agent-glow" : ""}`} style={{ width: size, height: size }}>
      <span className="absolute rounded-full border border-white/25" style={{ inset: size * 0.16 }} />
      <span className="rounded-full bg-accent" style={{ width: size * 0.32, height: size * 0.32, boxShadow: "0 0 10px rgba(240,84,26,.8)" }} />
    </div>
  );
}

export function ActorAvatar({ id, employees, size = 28 }: { id: string; employees: Employee[]; size?: number }) {
  const e = employees.find((x) => x.id === id);
  if (e) return <Avatar name={e.name} color={e.color} size={size} />;
  return <SystemAvatar id={id} size={size} />;
}

export function actorName(id: string, employees: Employee[]) {
  if (id === "jarvis") return "JARVIS";
  if (id === "reviewer") return "Quality check";
  if (id === "founder") return "You";
  if (id === "system") return "System";
  return employees.find((e) => e.id === id)?.name || "Former employee";
}

export function statusColor(s: EmployeeStatus) {
  return s === "working" ? "bg-accent" : s === "waiting" ? "bg-warn" : s === "error" ? "bg-bad" : s === "paused" ? "bg-faint" : "bg-good";
}

const BADGE: Record<string, string> = {
  idle: "bg-good-2 text-good",
  working: "bg-accent-2 text-accent-ink",
  waiting: "bg-warn-2 text-warn",
  paused: "bg-line-2 text-muted",
  error: "bg-bad-2 text-bad",
  planning: "bg-sky-2 text-sky",
  running: "bg-accent-2 text-accent-ink",
  reviewing: "bg-sky-2 text-sky",
  awaiting_approval: "bg-warn-2 text-warn",
  completed: "bg-good-2 text-good",
  failed: "bg-bad-2 text-bad",
  pending: "bg-line-2 text-muted",
  review: "bg-sky-2 text-sky",
  revising: "bg-warn-2 text-warn",
  done: "bg-good-2 text-good",
  approved: "bg-good-2 text-good",
  executed: "bg-good-2 text-good",
  rejected: "bg-line-2 text-muted",
};

const LABEL: Record<string, string> = {
  idle: "Ready",
  working: "Running",
  waiting: "Waiting for you",
  paused: "Paused",
  error: "Problem",
  planning: "Planning",
  running: "In progress",
  reviewing: "Finishing up",
  awaiting_approval: "Needs your OK",
  completed: "Done",
  failed: "Failed",
  pending: "Queued",
  review: "Quality check",
  revising: "Improving",
  done: "Done",
  approved: "Approved",
  executed: "Sent",
  rejected: "Declined",
};

export function Badge({ s }: { s: EmployeeStatus | MissionStatus | TaskStatus | string }) {
  return (
    <span className={`inline-flex h-6 w-fit shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium ${BADGE[s] || "bg-line-2 text-muted"}`}>
      {["working", "planning", "running", "reviewing", "review", "revising"].includes(s) && <span className="h-1.5 w-1.5 rounded-full bg-current pulse" />}
      {LABEL[s] || s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ")}
    </span>
  );
}

export function PageHeader({ title, subtitle, actions, kicker }: { title: string; subtitle?: string; actions?: ReactNode; kicker?: string }) {
  return (
    <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {kicker && <div className="kicker mb-2">{kicker}</div>}
        <h1 className="text-[30px] font-bold leading-[1.05] text-ink sm:text-[36px]">{title}</h1>
        {subtitle && <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Empty({ title, text, action, icon }: { title: string; text: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="panel paper-grain flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-ink text-panel">{icon || <InboxIcon size={22} />}</div>
      <div className="font-display text-[19px] font-bold text-ink">{title}</div>
      <p className="mt-1.5 max-w-md text-[14px] leading-relaxed text-muted">{text}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Spinner({ size = 14 }: { size?: number }) {
  return (
    <svg className="animate-spin" width={size} height={size} viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
      <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function Typing() {
  return (
    <span className="typing inline-flex gap-0.5 text-lg leading-none text-faint">
      <span>•</span>
      <span>•</span>
      <span>•</span>
    </span>
  );
}

export function useNow(interval = 30000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(t);
  }, [interval]);
  return now;
}

export function timeAgo(at: number, now = Date.now()) {
  const s = Math.max(0, Math.floor((now - at) / 1000));
  if (s < 10) return "just now";
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function usd(n: number) {
  if (n === 0) return "$0.00";
  if (n < 0.01) return `$${n.toFixed(4)}`;
  return `$${n.toFixed(2)}`;
}

export function fmtTokens(n: number) {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}

export function rating(e: Employee) {
  return e.stats.scoreCount ? e.stats.scoreSum / e.stats.scoreCount : null;
}

/** Minimal, XSS-safe Markdown renderer (headings, lists, tables, bold, italics, code, hr). */
/** Reads "₹1,20,000", "45%", "$3.5k" or "1200" as a number; null when the cell isn't numeric. */
function num(cell: string | undefined): number | null {
  if (!cell) return null;
  const c = cell.replace(/\*\*/g, "").trim();
  const m = c.match(/^[^\d\-+]{0,4}([-+]?\d[\d,]*(?:\.\d+)?)\s*([kKmMlL]|lakh|cr|crore)?\s*%?[^\d]{0,12}$/);
  if (!m) return null;
  let v = Number(m[1].replace(/,/g, ""));
  const unit = (m[2] || "").toLowerCase();
  if (unit === "k") v *= 1e3;
  else if (unit === "m") v *= 1e6;
  else if (unit === "l" || unit === "lakh") v *= 1e5;
  else if (unit === "cr" || unit === "crore") v *= 1e7;
  return Number.isFinite(v) ? v : null;
}

const CHART_COLORS = ["#f0541a", "#2563a8", "#1f8a5b", "#c98a12", "#7c3aed", "#0d9488", "#db2777", "#64748b"];

function cells(row: string) {
  return row.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
}

/** ```stats block: "Label | Value | note" rows as big number cards. */
function StatCards({ rows }: { rows: string[] }) {
  const items = rows.map(cells).filter((r) => r.length >= 2 && r[0]);
  if (!items.length) return null;
  return (
    <div className="md-stats" style={{ gridTemplateColumns: `repeat(${Math.min(items.length, 4)}, minmax(0, 1fr))` }}>
      {items.slice(0, 4).map((r, i) => (
        <div key={i} className="md-stat">
          <div className="md-stat-label">{r[0]}</div>
          <div className="md-stat-value">{r[1]}</div>
          {r[2] && <div className="md-stat-note">{r[2]}</div>}
        </div>
      ))}
    </div>
  );
}

/** ```chart block: first line "bar|line|pie | Title", then "Label | number" rows. */
function Chart({ rows }: { rows: string[] }) {
  const [head, ...rest] = rows.filter((r) => r.trim());
  if (!head) return null;
  const h = cells(head);
  let type = (h[0] || "bar").toLowerCase();
  let title = h.slice(1).join(" ");
  let data = rest.map(cells).map((r) => ({ label: r[0], value: num(r[1]) })).filter((d): d is { label: string; value: number } => !!d.label && d.value !== null);
  if (!["bar", "line", "pie"].includes(type)) {
    // No type line: treat the first line as data too.
    const first = num(h[1]);
    if (first !== null) data = [{ label: h[0], value: first }, ...data];
    title = "";
    type = "bar";
  }
  data = data.slice(0, 10);
  if (data.length < 2) return null;
  const max = Math.max(...data.map((d) => Math.abs(d.value)), 1);
  const fmt = (v: number) => (Math.abs(v) >= 1e7 ? `${+(v / 1e7).toFixed(1)}Cr` : Math.abs(v) >= 1e5 ? `${+(v / 1e5).toFixed(1)}L` : Math.abs(v) >= 1e3 ? `${+(v / 1e3).toFixed(1)}k` : `${+v.toFixed(1)}`);
  return (
    <figure className="md-chart">
      {title && <figcaption>{title}</figcaption>}
      {type === "pie" ? (() => {
        const total = data.reduce((a, d) => a + Math.max(0, d.value), 0) || 1;
        let acc = 0;
        return (
          <div className="flex flex-wrap items-center gap-5">
            <svg viewBox="0 0 42 42" width="132" height="132" role="img" aria-label={title || "Pie chart"}>
              <circle cx="21" cy="21" r="15.9" fill="none" stroke="var(--color-line-2)" strokeWidth="7" />
              {data.map((d, i) => {
                const pct = (Math.max(0, d.value) / total) * 100;
                const el = <circle key={i} cx="21" cy="21" r="15.9" fill="none" stroke={CHART_COLORS[i % CHART_COLORS.length]} strokeWidth="7" strokeDasharray={`${pct} ${100 - pct}`} strokeDashoffset={25 - acc} />;
                acc += pct;
                return el;
              })}
            </svg>
            <ul className="md-legend">
              {data.map((d, i) => <li key={i}><span style={{ background: CHART_COLORS[i % CHART_COLORS.length] }} />{d.label}<b>{Math.round((Math.max(0, d.value) / total) * 100)}%</b></li>)}
            </ul>
          </div>
        );
      })() : type === "line" ? (() => {
        const W = 520, H = 170, P = 24;
        const min = Math.min(...data.map((d) => d.value), 0);
        const span = max - min || 1;
        const pts = data.map((d, i) => [P + (i * (W - 2 * P)) / (data.length - 1), H - P - ((d.value - min) / span) * (H - 2 * P)]);
        return (
          <svg viewBox={`0 0 ${W} ${H + 18}`} className="w-full" role="img" aria-label={title || "Line chart"}>
            <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke="#f0541a" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
            <polygon points={`${P},${H - P} ${pts.map((p) => p.join(",")).join(" ")} ${W - P},${H - P}`} fill="#f0541a" opacity="0.08" />
            {pts.map((p, i) => (
              <g key={i}>
                <circle cx={p[0]} cy={p[1]} r="4" fill="#fff" stroke="#f0541a" strokeWidth="2.5" />
                <text x={p[0]} y={p[1] - 10} textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--color-ink)">{fmt(data[i].value)}</text>
                <text x={p[0]} y={H + 10} textAnchor="middle" fontSize="11" fill="var(--color-muted)">{data[i].label.slice(0, 12)}</text>
              </g>
            ))}
          </svg>
        );
      })() : (
        <div className="space-y-2">
          {data.map((d, i) => (
            <div key={i} className="md-bar">
              <span className="md-bar-label" title={d.label}>{d.label}</span>
              <span className="md-bar-track"><span style={{ width: `${Math.max(3, (Math.abs(d.value) / max) * 100)}%`, background: CHART_COLORS[i % CHART_COLORS.length] }} /></span>
              <b>{fmt(d.value)}</b>
            </div>
          ))}
        </div>
      )}
    </figure>
  );
}

export function Markdown({ text, className = "" }: { text: string; className?: string }) {
  const lines = (text || "").replace(/\r/g, "").split("\n");
  const out: ReactNode[] = [];
  let i = 0;
  let key = 0;
  const inline = (s: string): ReactNode[] => {
    const parts: ReactNode[] = [];
    const re = /(\*\*[^*]+\*\*|`[^`]+`|_[^_\s][^_]*_|\[S\d+\])/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(s))) {
      if (m.index > last) parts.push(s.slice(last, m.index));
      const t = m[0];
      if (t.startsWith("**")) parts.push(<strong key={key++}>{t.slice(2, -2)}</strong>);
      else if (t.startsWith("`")) parts.push(<code key={key++}>{t.slice(1, -1)}</code>);
      else if (t.startsWith("[S")) parts.push(<span key={key++} className="mx-0.5 rounded bg-accent-2 px-1 text-[11px] font-semibold text-accent-ink">{t.slice(1, -1)}</span>);
      else parts.push(<em key={key++}>{t.slice(1, -1)}</em>);
      last = m.index + t.length;
    }
    if (last < s.length) parts.push(s.slice(last));
    return parts;
  };
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    // Fenced blocks: ```stats and ```chart become visuals; anything else is shown as code.
    const fence = l.match(/^\s*```\s*([\w-]*)/);
    if (fence) {
      const kind = fence[1].toLowerCase();
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) body.push(lines[i++]);
      i++;
      if (kind === "stats") out.push(<StatCards key={key++} rows={body} />);
      else if (kind === "chart") out.push(<Chart key={key++} rows={body} />);
      else out.push(<pre key={key++} className="md-pre"><code>{body.join("\n")}</code></pre>);
      continue;
    }
    // Same blocks when the ``` markers were lost: a bare "stats" / "chart" line followed by "a | b" rows.
    const bare = l.trim().toLowerCase();
    if ((bare === "stats" || bare === "chart") && /\|/.test(lines[i + 1] || "") && !/^\s*\|/.test(lines[i + 1] || "")) {
      const body: string[] = [];
      i++;
      while (i < lines.length && lines[i].trim() && /\|/.test(lines[i]) && !/^\s*\|/.test(lines[i])) body.push(lines[i++]);
      out.push(bare === "stats" ? <StatCards key={key++} rows={body} /> : <Chart key={key++} rows={body} />);
      continue;
    }
    // "**In short:** ..." becomes a highlighted summary at the top.
    const short = l.match(/^\s*\**\s*(in short|tl;?dr|summary|bottom line)\s*:?\s*\**\s*:?\s*(.+)$/i);
    if (short && out.length < 3) {
      out.push(<div key={key++} className="md-short"><span className="md-short-tag">In short</span><span>{inline(short[2].replace(/^\**\s*/, ""))}</span></div>);
      i++;
      continue;
    }
    if (/^\s*>\s?/.test(l)) {
      const q: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, ""));
      out.push(<div key={key++} className="md-callout">{inline(q.join(" "))}</div>);
      continue;
    }
    if (/^---+\s*$/.test(l)) { out.push(<hr key={key++} />); i++; continue; }
    const h = l.match(/^(#{1,4})\s+(.*)/);
    if (h) {
      const lvl = h[1].length;
      const content = inline(h[2]);
      out.push(lvl === 1 ? <h1 key={key++}>{content}</h1> : lvl === 2 ? <h2 key={key++}>{content}</h2> : <h3 key={key++}>{content}</h3>);
      i++;
      continue;
    }
    if (/^\s*\|/.test(l)) {
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) {
        const cells = lines[i].trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells);
        i++;
      }
      if (rows.length) {
        // A column that is mostly numbers gets in-cell bars, so the table reads at a glance.
        const body = rows.slice(1);
        const numCol = body.length >= 3 ? rows[0].findIndex((_, j) => j > 0 && body.filter((r) => num(r[j]) !== null).length >= body.length * 0.8) : -1;
        const max = numCol > 0 ? Math.max(...body.map((r) => Math.abs(num(r[numCol]) || 0)), 1) : 1;
        out.push(
          <div key={key++} className="overflow-x-auto">
            <table>
              <thead><tr>{rows[0].map((c, j) => <th key={j}>{inline(c)}</th>)}</tr></thead>
              <tbody>{body.map((r, ri) => <tr key={ri}>{r.map((c, j) => (
                <td key={j}>
                  {j === numCol && num(c) !== null ? (
                    <span className="md-databar"><span style={{ width: `${Math.max(4, (Math.abs(num(c) || 0) / max) * 100)}%` }} /><b>{inline(c)}</b></span>
                  ) : inline(c)}
                </td>
              ))}</tr>)}</tbody>
            </table>
          </div>
        );
      }
      continue;
    }
    if (/^\s*[-*•]\s+/.test(l)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*•]\s+/, ""));
      out.push(<ul key={key++}>{items.map((it, j) => <li key={j}>{inline(it)}</li>)}</ul>);
      continue;
    }
    if (/^\s*\d+[.)]\s+/.test(l)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*\d+[.)]\s+/, ""));
      out.push(<ol key={key++}>{items.map((it, j) => <li key={j}>{inline(it)}</li>)}</ol>);
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|\s*[-*•]\s|\s*\d+[.)]\s|\s*\||---)/.test(lines[i])) para.push(lines[i++]);
    if (!para.length) { para.push(lines[i++]); }
    out.push(<p key={key++}>{inline(para.join(" "))}</p>);
  }
  return <div className={`md ${className}`}>{out}</div>;
}

const MODEL_TINT: Record<string, string> = { "GPT-OSS 120B": "#10a37f", "GPT-OSS 20B": "#10a37f", Qwen: "#615ced", "Gemini Flash": "#2563eb", "Gemini Lite": "#2563eb", Llama: "#0866ff", Mistral: "#fa520f", "Free model": "#8f897c" };

/** Small pill naming the AI model that wrote something (multi-model collaboration made visible). */
export function ModelChip({ model, className = "" }: { model?: string; className?: string }) {
  if (!model) return null;
  const c = MODEL_TINT[model] || "#8f897c";
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-px text-[10.5px] font-semibold leading-[16px] ${className}`} style={{ borderColor: `${c}40`, color: c, background: `${c}0d` }} title={`Written by the ${model} AI model`}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: c }} />{model}
    </span>
  );
}
