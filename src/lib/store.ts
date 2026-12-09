import fs from "fs";
import path from "path";
import { EventEmitter } from "events";
import type { AppState, CompanyEvent, DB, Employee } from "./types";
import { providerInfo } from "./llm";
import { getConfig } from "./config";
import { looksHuman, pickCodename } from "./roles";

const DATA_DIR = path.join(process.cwd(), "data");
const DB_FILE = path.join(DATA_DIR, "db.json");
const DB_VERSION = 1;

function emptyDB(): DB {
  return { version: DB_VERSION, company: null, employees: [], missions: [], approvals: [], docs: [], events: [], meetings: [], sites: [], automations: [], conversations: [], appointments: [], contacts: [], business: { days: [1, 2, 3, 4, 5, 6], open: "09:00", close: "18:00", slotMin: 30 }, inbox: [], inboxMeta: { lastSync: null, error: null, autoReply: "smart", categories: ["customer question", "booking"], agentId: null, enabledAt: null, lastReport: "" }, campaigns: [], flags: {} };
}

interface G {
  __roxDB?: DB;
  __roxBus?: EventEmitter;
  __roxSaveTimer?: NodeJS.Timeout | null;
  __roxMigrated?: boolean;
}
const g = globalThis as unknown as G;

function load(): DB {
  try {
    if (fs.existsSync(DB_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, "utf8")) as DB;
      if (parsed && parsed.version === DB_VERSION) return migrate({ ...emptyDB(), ...parsed });
    }
    // A fresh server (e.g. a hosted demo) starts from the demo company in seed/demo.json.
    const SEED = path.join(process.cwd(), "seed", "demo.json");
    if (process.env.ROX_DEMO_SEED !== "off" && fs.existsSync(SEED)) {
      const seeded = JSON.parse(fs.readFileSync(SEED, "utf8")) as DB;
      if (seeded && seeded.version === DB_VERSION) return migrate({ ...emptyDB(), ...seeded });
    }
  } catch (e) {
    console.error("[store] failed to read db, starting fresh", e);
  }
  return emptyDB();
}

/** Employees are AI agents: rename any old human-style names to agent codenames. */
function migrate(d: DB): DB {
  d.flags = d.flags || {};
  // a meeting that was mid-conversation when the server stopped hands the turn back to the founder
  (d.meetings || []).forEach((m) => { if (m.status === "running") { m.status = "waiting"; m.speakingId = null; } });
  if (!d.flags.bizTool) {
    d.flags.bizTool = true;
    d.employees.forEach((e) => { if (["Finance", "Executive", "Marketing", "Sales", "Operations"].includes(e.department) && !e.tools.includes("business_data")) e.tools.push("business_data"); });
  }
  if (!d.flags.redactCards) {
    // Card numbers a customer typed before masking existed are masked in saved chats too.
    d.flags.redactCards = true;
    (d.conversations || []).forEach((c) => c.messages.forEach((m) => {
      if (m.from === "customer") m.text = m.text.replace(/\b(?:\d[ -]?){13,19}\b/g, (x) => {
        const digits = x.replace(/\D/g, "");
        return digits.length >= 13 ? `[card number removed •••• ${digits.slice(-4)}]` : x;
      });
    }));
  }
  if (!d.flags.smartReply) {
    // Auto-reply is smart by default: safe emails answered, the rest wait for the founder.
    d.flags.smartReply = true;
    if (d.inboxMeta.autoReply === "send" || d.inboxMeta.autoReply === "off") d.inboxMeta.autoReply = "smart";
    if (!d.inboxMeta.enabledAt) d.inboxMeta.enabledAt = Date.now();
    d.inboxMeta.categories = d.inboxMeta.categories.filter((c) => c !== "sales lead");
  }
  if (!d.flags.webTool) {
    d.flags.webTool = true;
    d.employees.forEach((e) => { if (!e.tools.includes("web_research")) e.tools.push("web_research"); });
  }
  const taken = new Set(d.employees.map((e) => e.name));
  d.employees.forEach((e, i) => {
    if (!looksHuman(e.name)) return;
    const old = e.name;
    taken.delete(old);
    e.name = pickCodename(taken, i * 5);
    taken.add(e.name);
    const first = old.split(" ")[0];
    const swap = (t: string) => t.split(old).join(e.name).split(first).join(e.name);
    d.events.forEach((ev) => (ev.text = swap(ev.text)));
    d.missions.forEach((m) => m.messages.forEach((msg) => (msg.text = swap(msg.text))));
    d.approvals.forEach((a) => {
      a.reason = swap(a.reason);
      a.action.body = swap(a.action.body);
    });
  });
  return d;
}

export function db(): DB {
  if (!g.__roxDB) g.__roxDB = load();
  if (!g.__roxMigrated) {
    g.__roxMigrated = true;
    migrate(g.__roxDB);
    setTimeout(() => touch("migrate"), 0);
  }
  return g.__roxDB;
}

export function bus(): EventEmitter {
  if (!g.__roxBus) {
    g.__roxBus = new EventEmitter();
    g.__roxBus.setMaxListeners(200);
  }
  return g.__roxBus;
}

function persistNow() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = DB_FILE + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(db()));
    fs.renameSync(tmp, DB_FILE);
  } catch (e) {
    console.error("[store] persist failed", e);
  }
}

/** Mark the DB as changed: schedules a save and notifies live subscribers. */
export function touch(reason = "change") {
  if (g.__roxSaveTimer) clearTimeout(g.__roxSaveTimer);
  g.__roxSaveTimer = setTimeout(() => {
    g.__roxSaveTimer = null;
    persistNow();
  }, 250);
  bus().emit("change", reason);
}

export function uid(prefix = "") {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function logEvent(e: Omit<CompanyEvent, "id" | "at">) {
  const d = db();
  d.events.unshift({ ...e, id: uid("ev_"), at: Date.now() });
  if (d.events.length > 500) d.events.length = 500;
  touch("event");
}

export function getEmployee(id: string): Employee | undefined {
  return db().employees.find((e) => e.id === id);
}

export function resetDB() {
  g.__roxDB = emptyDB();
  persistNow();
  bus().emit("change", "reset");
}

export function snapshot(): AppState {
  const d = db();
  return {
    version: d.version,
    company: d.company,
    employees: d.employees,
    // Full text only for the newest / running jobs; older ones are trimmed (opened on demand).
    missions: d.missions.slice(0, 40).map((m, i) => i < 6 || !["completed", "failed"].includes(m.status) ? m : {
      ...m,
      lite: true,
      deliverable: "",
      messages: m.messages.slice(-1),
      messageCount: m.messages.length,
      tasks: m.tasks.map((t) => ({ ...t, output: t.output.slice(0, 260), description: t.description.slice(0, 200) })),
    }),
    approvals: d.approvals.slice(0, 100),
    events: d.events.slice(0, 80),
    meetings: (d.meetings || []).slice(0, 30),
    sites: (d.sites || []).map(({ html, versions, ...rest }) => ({ ...rest, versionCount: versions.length, size: html.length })),
    automations: d.automations || [],
    conversations: d.conversations.slice(0, 80),
    appointments: d.appointments.slice(0, 200),
    contacts: d.contacts.slice(0, 500),
    business: d.business,
    inbox: d.inbox.slice(0, 150).map(({ text, ...rest }) => rest),
    inboxMeta: d.inboxMeta,
    campaigns: d.campaigns.slice(0, 60),
    integrations: integrationSummary(),
    docs: d.docs.map(({ chunks, ...rest }) => ({
      ...rest,
      chunkCount: chunks.length,
      preview: (chunks[0]?.text || "").slice(0, 220),
    })),
    provider: providerInfo(),
  };
}

function integrationSummary() {
  const all = (getConfig() as { integrations?: Record<string, { status: string }> }).integrations || {};
  return Object.entries(all).map(([id, v]) => ({ id, name: id, status: v.status }));
}
