import { db, getEmployee, logEvent, touch, uid } from "./store";
import type { Automation } from "./types";
import { startMission } from "./engine";

/**
 * Automations: recurring commands the AI team runs on a schedule (hourly / daily / weekly).
 * A lightweight in-process scheduler checks every 30s while the app is running.
 */

export function computeNext(a: Pick<Automation, "every" | "time" | "weekday">, from = Date.now()): number {
  if (a.every === "hour") return from + 60 * 60 * 1000;
  const [hh, mm] = (a.time || "09:00").split(":").map((x) => Number(x) || 0);
  const d = new Date(from);
  d.setSeconds(0, 0);
  d.setHours(hh, mm);
  if (a.every === "day") {
    if (d.getTime() <= from) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  let add = (a.weekday - d.getDay() + 7) % 7;
  if (add === 0 && d.getTime() <= from) add = 7;
  d.setDate(d.getDate() + add);
  return d.getTime();
}

export function createAutomation(input: { name?: string; command: string; every: Automation["every"]; time?: string; weekday?: number; assigneeId?: string | null }) {
  const command = (input.command || "").trim();
  if (command.length < 5) throw new Error("Tell the team what to do each time");
  if (!["hour", "day", "week"].includes(input.every)) throw new Error("Pick how often");
  if (input.assigneeId && !getEmployee(input.assigneeId)) throw new Error("Agent not found");
  const a: Automation = {
    id: uid("auto_"),
    name: (input.name || "").trim() || command.slice(0, 50),
    command,
    assigneeId: input.assigneeId || null,
    every: input.every,
    time: /^\d{1,2}:\d{2}$/.test(input.time || "") ? input.time! : "09:00",
    weekday: Math.max(0, Math.min(6, Number(input.weekday ?? 1))),
    enabled: true,
    createdAt: Date.now(),
    lastRunAt: null,
    nextRunAt: 0,
    runs: [],
  };
  a.nextRunAt = computeNext(a);
  db().automations.unshift(a);
  logEvent({ type: "config", actorId: "founder", text: `Created automation "${a.name}"` });
  touch("automation");
  return a;
}

function find(id: string) {
  const a = db().automations.find((x) => x.id === id);
  if (!a) throw new Error("Automation not found");
  return a;
}

export function runAutomation(id: string, manual = false) {
  const a = find(id);
  const last = a.runs[0] && db().missions.find((m) => m.id === a.runs[0].missionId);
  if (!manual && last && ["planning", "running", "reviewing"].includes(last.status)) {
    a.nextRunAt = computeNext(a);
    return null; // previous run still in progress — skip this slot
  }
  if (a.assigneeId && !getEmployee(a.assigneeId)) a.assigneeId = null;
  const m = startMission(a.command, { assigneeId: a.assigneeId || undefined, source: `automation:${a.name}` });
  a.lastRunAt = Date.now();
  a.runs.unshift({ at: Date.now(), missionId: m.id });
  if (a.runs.length > 20) a.runs.length = 20;
  a.nextRunAt = computeNext(a);
  logEvent({ type: "mission", actorId: "jarvis", text: `Automation "${a.name}" ran${manual ? " (manually)" : ""}`, missionId: m.id });
  touch("automation");
  return m;
}

export function updateAutomation(id: string, patch: Partial<Pick<Automation, "enabled" | "name" | "command" | "every" | "time" | "weekday" | "assigneeId">>) {
  const a = find(id);
  Object.assign(a, patch);
  a.nextRunAt = computeNext(a);
  touch("automation");
  return a;
}

export function deleteAutomation(id: string) {
  const d = db();
  d.automations = d.automations.filter((a) => a.id !== id);
  touch("automation");
}

const g = globalThis as unknown as { __roxScheduler?: NodeJS.Timeout };

export function ensureScheduler() {
  if (g.__roxScheduler) return;
  void import("./integrations").then((m) => m.startTelegram()).catch(() => undefined);
  void import("./inbox").then((m) => m.inboxTick()).catch(() => undefined); // live from the start
  g.__roxScheduler = setInterval(() => {
    void import("./inbox").then((m) => m.inboxTick()).catch(() => undefined);
    void import("./frontdesk").then((m) => m.appointmentTick()).catch(() => undefined);
    try {
      const d = db();
      if (!d.company || !d.employees.length) return;
      const now = Date.now();
      for (const a of d.automations) if (a.enabled && a.nextRunAt <= now) runAutomation(a.id);
    } catch (e) {
      console.error("[automations]", e);
    }
  }, 30_000);
}
